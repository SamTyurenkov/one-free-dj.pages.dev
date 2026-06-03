import $ from 'jquery'
import WaveSurfer from 'wavesurfer.js'
import MinimapPlugin from 'wavesurfer.js/dist/plugins/minimap.esm.js'
import RegionsPlugin from 'wavesurfer.js/dist/plugins/regions.esm.js'
import { createDriveAudioUrl } from './drive.js'
import { loadMixOverride } from './firebase.js'
import { renderMixEditor } from './editor.js'

window.containers = []
window.mixes = []
window.mixData = []
window.waveSurfers = []
window.regions = []
window.markers = []
window.waves = []
window.loaders = []
window.minimaps = []

function formatTime(value) {
  const totalSeconds = parseFloat(value).toFixed(2)
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = parseInt(totalSeconds % 60) > 9
    ? parseInt(totalSeconds % 60)
    : `0${parseInt(totalSeconds % 60)}`

  return `${minutes}:${seconds}`
}

async function fetchJson(url, fallback = null) {
  try {
    const response = await fetch(url)

    if (!response.ok) {
      throw new Error(`HTTP error ${response.status}`)
    }

    return await response.json()
  } catch (error) {
    console.warn(`Failed to load ${url}`, error)
    return fallback
  }
}

function getMixId(fileName) {
  return fileName.replace(/\.[^.]+$/, '')
}

function getMixUrl(fileName, override) {
  if (override?.audio?.url) return override.audio.url
  if (override?.audio?.driveFileId) return createDriveAudioUrl(override.audio.driveFileId)
  if (override?.driveFileId) return createDriveAudioUrl(override.driveFileId)

  return `./build/audio/mixes/mp3/${fileName}`
}

function createContainers() {
  $('#content-tab-mixes').empty()

  for (let i = window.mixes.length; i > 0; i -= 1) {
    const key = Object.keys(window.mixes)[i - 1]
    const mix = document.createElement('div')
    mix.innerHTML = '<h3></h3>'
    mix.setAttribute('id', `mix_${key}`)
    mix.setAttribute('data-key', key)
    mix.setAttribute('class', 'single_mix')

    const loader = document.createElement('div')
    loader.setAttribute('class', 'loader')
    loader.innerHTML = 'Waveform Loading'
    window.loaders[key] = loader
    $(mix).append(loader)

    $('#content-tab-mixes').append(mix)
    window.containers[key] = mix
  }
}

async function loadMixData() {
  await Promise.all(window.mixes.map(async (fileName, key) => {
    const mixId = getMixId(fileName)
    const metaJson = `${mixId}.json`
    const [localMeta, localWave, override] = await Promise.all([
      fetchJson(`./build/audio/mixes/meta_jsons/${metaJson}`, { name: mixId, tracklist: [] }),
      fetchJson(`./build/audio/mixes/wave_jsons/${metaJson}`),
      loadMixOverride(mixId),
    ])

    const meta = override?.meta || localMeta
    const wave = override?.wave || localWave

    window.mixData[key] = {
      id: mixId,
      fileName,
      audioUrl: getMixUrl(fileName, override),
      meta,
      wave,
      override,
    }

    window.containers[key].querySelector('h3').innerHTML = meta.name
    window.markers[key] = meta.tracklist || []
    window.waves[key] = wave
  }))
}

function addRegions(key) {
  for (const marker of window.markers[key]) {
    const contentDiv = document.createElement('div')
    contentDiv.className = 'wavesurfer-region'
    contentDiv.innerHTML = marker.label

    window.regions[key].addRegion({
      start: marker.time,
      content: contentDiv,
      color: marker.color,
      drag: false,
    })
  }
}

function addRegionStyles(key) {
  const host = document.querySelectorAll(`#mix_${key} div`)?.[1]?.querySelectorAll('div')?.[1]
  if (!host?.shadowRoot) return

  const style = document.createElement('style')
  style.innerHTML = '.wrapper > div:nth-child(3) > div {pointer-events:none !important} .wavesurfer-region { cursor:initial; pointer-events:all !important; margin-top: 0 !important; opacity: 0; color: white; white-space: nowrap; font-size: 9px; } .wavesurfer-region:hover {opacity:1} .wavesurfer-region span {color: #bebebe;}'
  host.shadowRoot.appendChild(style)
}

function createSurfer(key) {
  const mix = window.mixData[key]
  const peaks = mix.wave?.data ? [mix.wave.data] : undefined

  window.regions[key] = RegionsPlugin.create({
    drag: false,
  })

  window.waveSurfers[key] = WaveSurfer.create({
    container: document.querySelector(`#mix_${key}`),
    waveColor: '#e2715d',
    barWidth: 2,
    progressColor: '#ff211e',
    backend: 'MediaElementWebAudio',
    normalize: true,
    height: 80,
    scrollParent: true,
    hideScrollbar: true,
    peaks,
    url: mix.audioUrl,
    minPxPerSec: 50,
  })

  window.minimaps[key] = window.waveSurfers[key].registerPlugin(
    MinimapPlugin.create({
      container: document.querySelector(`#mix_${key}`),
      scrollParent: false,
      height: 30,
      autoCenter: true,
      waveColor: '#858585',
      progressColor: '#666',
      fillParent: true,
      hideScrollbar: true,
      interact: true,
      minPxPerSec: 1,
      peaks,
      plugins: [window.regions[key]],
    }),
  )

  window.waveSurfers[key].on('audioprocess', (currentTime) => {
    const current = document.querySelector(`#mix_${key} .current`)
    if (current) current.innerHTML = formatTime(currentTime)
  })

  window.waveSurfers[key].on('decode', () => {
    addRegions(key)
    window.loaders[key].remove()
    addRegionStyles(key)

    $(`#mix_${key}`).append(`<span class="duration">${formatTime(window.waveSurfers[key].getDuration())}</span>`)
    $(`#mix_${key}`).append('<span class="current">0:00</span>')
  })

  window.waveSurfers[key].on('error', (message) => {
    console.warn(`${key} ${message}`)
    window.loaders[key].innerHTML = 'Audio loading failed'
  })
}

async function initMixes() {
  const contentsJson = await fetchJson('./build/contents.json')

  window.mixes = contentsJson.audio.mixes.mp3.files
  createContainers()
  await loadMixData()
  renderMixEditor(window.mixData)

  for (const key in window.mixes) {
    createSurfer(key)
  }
}

$(function () {
  $('.content_tabs_select_el').on('click', function () {
    const target = this.getAttribute('data-id')

    $('.content_tabs_select_el').removeClass('selected')
    $('.content_tabs_selections_el').removeClass('selected')

    $(this).addClass('selected')
    $(`#${target}`).addClass('selected')
  })

  initMixes()
})
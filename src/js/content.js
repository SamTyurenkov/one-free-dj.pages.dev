import $ from 'jquery'
import WaveSurfer from 'wavesurfer.js'
import MinimapPlugin from 'wavesurfer.js/dist/plugins/minimap.esm.js'
import RegionsPlugin from 'wavesurfer.js/dist/plugins/regions.esm.js'
import { createDriveAudioUrl } from './drive.js'
import { loadMixes } from './firebase.js'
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

function getMixUrl(mix) {
  if (mix.driveFileId) return createDriveAudioUrl(mix.driveFileId)

  return null
}

function createContainers() {
  $('#content-tab-mixes').empty()

  if (!window.mixData.length) {
    $('#content-tab-mixes').append('<p>No mixes configured.</p>')
    return
  }

  for (let i = window.mixData.length; i > 0; i -= 1) {
    const key = i - 1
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

function hydrateMixData(mixes) {
  window.mixData = mixes.map((mix) => ({
    ...mix,
    audioUrl: getMixUrl(mix),
    meta: mix.meta || { name: mix.driveFileId, tracklist: [] },
    wave: mix.wave || null,
  }))

  window.mixes = window.mixData.map((mix) => mix.driveFileId)
}

function populateMixContainers() {
  window.mixData.forEach((mix, key) => {
    window.containers[key].querySelector('h3').innerHTML = mix.meta.name || mix.driveFileId
    window.markers[key] = mix.meta.tracklist || []
    window.waves[key] = mix.wave
  })
}

function addRegions(key) {
  const markers = window.markers[key] || []
  const duration = window.waveSurfers[key].getDuration()

  markers.forEach((marker, index) => {
    const start = Number(marker.time)
    const nextStart = Number(markers[index + 1]?.time)
    const end = Number.isFinite(nextStart) && nextStart > start
      ? nextStart
      : duration

    if (!Number.isFinite(start)) return

    const contentDiv = document.createElement('div')
    contentDiv.className = 'wavesurfer-region'
    contentDiv.innerHTML = marker.label

    window.regions[key].addRegion({
      start,
      end,
      content: contentDiv,
      color: marker.color,
      drag: false,
    })
  })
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
  const container = document.querySelector(`#mix_${key}`)

  if (!mix.audioUrl) {
    window.loaders[key].innerHTML = 'Audio URL missing'
    return
  }

  window.waveSurfers[key] = WaveSurfer.create({
    container,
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

  window.regions[key] = window.waveSurfers[key].registerPlugin(
    RegionsPlugin.create({
      drag: false,
    }),
  )

  window.minimaps[key] = window.waveSurfers[key].registerPlugin(
    MinimapPlugin.create({
      container,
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
  const mixes = await loadMixes()

  hydrateMixData(mixes)
  createContainers()
  populateMixContainers()
  renderMixEditor(window.mixData)

  for (const key in window.mixData) {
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
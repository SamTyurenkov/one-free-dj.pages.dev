import {
  logout,
  onAuthChange,
  removeMix,
  saveMix,
  signInWithGoogle,
  ADMIN_EMAIL,
} from './firebase.js'
import { createDriveAudioUrl, extractDriveFileId } from './drive.js'

let mixes = []
let selectedKey = ''
let authState = null

const NEW_MIX_KEY = '__new__'

function getEditorElements() {
  return {
    root: document.querySelector('#admin-editor'),
    authStatus: document.querySelector('#auth-status'),
    authForm: document.querySelector('#auth-form'),
    google: document.querySelector('#auth-google'),
    logout: document.querySelector('#auth-logout'),
    error: document.querySelector('#auth-error'),
    editorForm: document.querySelector('#mix-editor-form'),
    select: document.querySelector('#mix-editor-select'),
    driveFileId: document.querySelector('#mix-drive-file-id'),
    mixName: document.querySelector('#mix-name'),
    trackAdd: document.querySelector('#track-add'),
    trackList: document.querySelector('#track-list'),
    wave: document.querySelector('#mix-wave-json'),
    analyzeWaveform: document.querySelector('#mix-analyze-waveform'),
    save: document.querySelector('#mix-save'),
    remove: document.querySelector('#mix-remove'),
    saveStatus: document.querySelector('#mix-save-status'),
  }
}

function stringifyJson(value) {
  return JSON.stringify(value || {}, null, 2)
}

function parseJson(value, fallback = null) {
  return value.trim() ? JSON.parse(value) : fallback
}

function escapeHtml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;')
}

function parseTrackLabel(label) {
  const container = document.createElement('div')
  container.innerHTML = label || ''
  const artist = container.querySelector('span')?.textContent.trim() || ''
  const text = container.textContent.trim()
  const trackName = artist ? text.slice(artist.length).trim() : text

  return { artist, trackName }
}

function setMessage(element, message, isError = false) {
  if (!element) return
  element.textContent = message || ''
  element.classList.toggle('error', isError)
}

function getEditorError(error) {
  if (error.code === 'permission-denied' || error.message?.includes('Missing or insufficient permissions')) {
    return 'Missing Firestore permission. Make sure you are signed in as sam.tyurenkov@gmail.com and deploy firestore.rules to this Firebase project.'
  }

  return error.message
}

function getSelectedMix() {
  return mixes[selectedKey]
}

function createTrackRow(track = {}) {
  const parsedLabel = parseTrackLabel(track.label)
  const row = document.createElement('div')
  row.className = 'track_row'
  row.innerHTML = `
    <input class="track_artist" type="text" placeholder="Artist">
    <input class="track_name" type="text" placeholder="Track name">
    <input class="track_time" type="number" min="0" step="1" placeholder="Start time, seconds">
    <button class="track_remove" type="button">Remove</button>
  `

  row.querySelector('.track_artist').value = parsedLabel.artist
  row.querySelector('.track_name').value = parsedLabel.trackName
  row.querySelector('.track_time').value = Number.isFinite(Number(track.time)) ? Number(track.time) : 0
  row.querySelector('.track_remove').addEventListener('click', () => row.remove())

  return row
}

function renderTrackRows(tracklist = []) {
  const elements = getEditorElements()

  elements.trackList.innerHTML = ''
  const tracks = tracklist.length ? tracklist : [{ label: '', time: 0, color: '#fff' }]
  tracks.forEach((track) => elements.trackList.append(createTrackRow(track)))
}

function readTrackRows() {
  const elements = getEditorElements()

  return Array.from(elements.trackList.querySelectorAll('.track_row'))
    .map((row) => {
      const artist = escapeHtml(row.querySelector('.track_artist').value.trim())
      const trackName = escapeHtml(row.querySelector('.track_name').value.trim())

      return {
        label: `<span>${artist}</span><br>${trackName}`,
        time: Number(row.querySelector('.track_time').value),
        color: '#fff',
      }
    })
    .filter((track) => track.label !== '<span></span><br>' && Number.isFinite(track.time))
    .sort((a, b) => a.time - b.time)
}

function renderSelectedMix() {
  const elements = getEditorElements()
  const mix = getSelectedMix()

  if (!elements.editorForm) return

  if (!mix) {
    elements.driveFileId.value = ''
    elements.mixName.value = ''
    elements.wave.value = ''
    elements.remove.hidden = true
    renderTrackRows()
    return
  }

  elements.driveFileId.value = mix.driveFileId || ''
  elements.mixName.value = mix.meta?.name || ''
  elements.wave.value = mix.wave ? stringifyJson(mix.wave) : ''
  elements.remove.hidden = false
  renderTrackRows(mix.meta?.tracklist || [])
}

function renderAuth() {
  const elements = getEditorElements()
  if (!elements.root || !authState) return

  const canEdit = Boolean(authState.firebaseEnabled && authState.user && authState.isAdmin)
  const signedIn = Boolean(authState.user)

  elements.authStatus.textContent = authState.firebaseEnabled
    ? signedIn
      ? `Signed in as ${authState.user.email || authState.user.displayName || authState.user.uid}`
      : `Чтобы редактировать миксы, нужно войти.`
    : 'Firebase is not configured'

  elements.authForm.hidden = !authState.firebaseEnabled || signedIn
  elements.logout.hidden = !signedIn
  elements.editorForm.hidden = !canEdit

  if (authState.firebaseEnabled && signedIn && !authState.isAdmin) {
    setMessage(elements.error, `Only ${ADMIN_EMAIL} can edit this site.`, true)
  } else {
    setMessage(elements.error, '')
  }
}

function bindAuthForm() {
  const elements = getEditorElements()
  if (!elements.root) return

  elements.google.addEventListener('click', async () => {
    const result = await signInWithGoogle()
    setMessage(elements.error, result.error, !result.success)
  })

  elements.logout.addEventListener('click', async () => {
    await logout()
  })
}

function bindEditorForm() {
  const elements = getEditorElements()
  if (!elements.root) return

  elements.select.addEventListener('change', () => {
    selectedKey = elements.select.value
    renderSelectedMix()
  })

  elements.trackAdd.addEventListener('click', () => {
    elements.trackList.append(createTrackRow())
  })

  elements.analyzeWaveform.addEventListener('click', async () => {
    try {
      const driveFileId = extractDriveFileId(elements.driveFileId.value)

      if (!driveFileId) {
        throw new Error('Google Drive file ID is required')
      }

      setMessage(elements.saveStatus, 'Analyzing waveform...')
      elements.driveFileId.value = driveFileId
      elements.wave.value = stringifyJson(await analyzeWaveform(driveFileId))
      setMessage(elements.saveStatus, 'Waveform analyzed')
    } catch (error) {
      setMessage(elements.saveStatus, getEditorError(error), true)
    }
  })

  elements.save.addEventListener('click', async () => {
    try {
      const previousDriveFileId = getSelectedMix()?.driveFileId
      const driveFileId = extractDriveFileId(elements.driveFileId.value)
      const meta = {
        name: elements.mixName.value.trim(),
        tracklist: readTrackRows(),
      }
      const wave = parseJson(elements.wave.value)

      if (!driveFileId) {
        throw new Error('Google Drive file ID is required')
      }

      elements.driveFileId.value = driveFileId
      await saveMix(driveFileId, {
        meta,
        wave,
      })

      if (previousDriveFileId && previousDriveFileId !== driveFileId) {
        await removeMix(previousDriveFileId)
      }

      const existingIndex = mixes.findIndex((mix) => mix.driveFileId === driveFileId)
      const nextMix = { driveFileId, meta, wave }

      if (existingIndex === -1) {
        mixes.push(nextMix)
        selectedKey = String(mixes.length - 1)
      } else {
        mixes[existingIndex] = nextMix
        selectedKey = String(existingIndex)
      }

      fillMixSelect()
      setMessage(elements.saveStatus, 'Saved')
    } catch (error) {
      setMessage(elements.saveStatus, getEditorError(error), true)
    }
  })

  elements.remove.addEventListener('click', async () => {
    try {
      const mix = getSelectedMix()

      if (!mix?.driveFileId) {
        throw new Error('Select a Drive ID to remove')
      }

      await removeMix(mix.driveFileId)
      mixes = mixes.filter((item) => item.driveFileId !== mix.driveFileId)
      selectedKey = mixes.length ? '0' : NEW_MIX_KEY
      fillMixSelect()
      setMessage(elements.saveStatus, 'Removed')
    } catch (error) {
      setMessage(elements.saveStatus, error.message, true)
    }
  })
}

function fillMixSelect() {
  const elements = getEditorElements()
  if (!elements.select) return

  elements.select.innerHTML = [
    '<option value="__new__">Add new Drive ID</option>',
    ...mixes.map((mix, key) => `<option value="${key}">${mix.driveFileId} - ${mix.meta?.name || ''}</option>`),
  ].join('')

  if (!mixes[selectedKey]) {
    selectedKey = mixes.length ? '0' : NEW_MIX_KEY
  }

  elements.select.value = selectedKey
  renderSelectedMix()
}

async function analyzeWaveform(driveFileId) {
  const response = await fetch(createDriveAudioUrl(driveFileId))

  if (!response.ok) {
    throw new Error(`Audio fetch failed: ${response.status} ${response.statusText}`)
  }

  const AudioContext = window.AudioContext || window.webkitAudioContext
  const audioContext = new AudioContext()
  const audioBuffer = await audioContext.decodeAudioData(await response.arrayBuffer())
  const channel = audioBuffer.getChannelData(0)
  const samples = 4096
  const blockSize = Math.ceil(channel.length / samples)
  const data = []

  for (let i = 0; i < samples; i += 1) {
    const start = i * blockSize
    const end = Math.min(start + blockSize, channel.length)
    let min = 0
    let max = 0

    for (let j = start; j < end; j += 1) {
      const value = channel[j]
      if (value < min) min = value
      if (value > max) max = value
    }

    data.push(Math.round(min * 128), Math.round(max * 128))
  }

  await audioContext.close()

  return {
    version: 2,
    channels: 1,
    sample_rate: audioBuffer.sampleRate,
    samples_per_pixel: blockSize,
    bits: 8,
    length: samples,
    data,
  }
}

export function renderMixEditor(mixData) {
  mixes = mixData
  fillMixSelect()
}

bindAuthForm()
bindEditorForm()
onAuthChange((nextState) => {
  authState = nextState
  renderAuth()
})

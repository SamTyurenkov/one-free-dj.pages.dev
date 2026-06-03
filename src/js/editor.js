import {
  logout,
  onAuthChange,
  saveMixOverride,
  signInWithEmail,
  signInWithGoogle,
  signUpWithEmail,
} from './firebase.js'

let mixes = []
let selectedKey = '0'
let authState = null

function getEditorElements() {
  return {
    root: document.querySelector('#admin-editor'),
    authStatus: document.querySelector('#auth-status'),
    authForm: document.querySelector('#auth-form'),
    email: document.querySelector('#auth-email'),
    password: document.querySelector('#auth-password'),
    signin: document.querySelector('#auth-signin'),
    signup: document.querySelector('#auth-signup'),
    google: document.querySelector('#auth-google'),
    logout: document.querySelector('#auth-logout'),
    error: document.querySelector('#auth-error'),
    editorForm: document.querySelector('#mix-editor-form'),
    select: document.querySelector('#mix-editor-select'),
    driveFileId: document.querySelector('#mix-drive-file-id'),
    audioUrl: document.querySelector('#mix-audio-url'),
    meta: document.querySelector('#mix-meta-json'),
    wave: document.querySelector('#mix-wave-json'),
    save: document.querySelector('#mix-save'),
    saveStatus: document.querySelector('#mix-save-status'),
  }
}

function stringifyJson(value) {
  return JSON.stringify(value || {}, null, 2)
}

function setMessage(element, message, isError = false) {
  if (!element) return
  element.textContent = message || ''
  element.classList.toggle('error', isError)
}

function getSelectedMix() {
  return mixes[selectedKey]
}

function renderSelectedMix() {
  const elements = getEditorElements()
  const mix = getSelectedMix()

  if (!mix || !elements.editorForm) return

  elements.driveFileId.value = mix.override?.audio?.driveFileId || mix.override?.driveFileId || ''
  elements.audioUrl.value = mix.override?.audio?.url || ''
  elements.meta.value = stringifyJson(mix.meta)
  elements.wave.value = mix.wave ? stringifyJson(mix.wave) : ''
}

function renderAuth() {
  const elements = getEditorElements()
  if (!elements.root || !authState) return

  const canEdit = Boolean(authState.firebaseEnabled && authState.user && authState.isAdmin)
  const signedIn = Boolean(authState.user)

  elements.authStatus.textContent = authState.firebaseEnabled
    ? signedIn
      ? `Signed in as ${authState.user.email || authState.user.displayName || authState.user.uid}`
      : 'Sign in to edit mix JSON'
    : 'Firebase is not configured'

  elements.authForm.hidden = !authState.firebaseEnabled || signedIn
  elements.logout.hidden = !signedIn
  elements.editorForm.hidden = !canEdit

  if (authState.firebaseEnabled && signedIn && !authState.isAdmin) {
    setMessage(elements.error, 'This account is signed in but is not listed as an admin.', true)
  } else {
    setMessage(elements.error, '')
  }
}

function bindAuthForm() {
  const elements = getEditorElements()
  if (!elements.root) return

  elements.signin.addEventListener('click', async () => {
    const result = await signInWithEmail(elements.email.value, elements.password.value)
    setMessage(elements.error, result.error, !result.success)
  })

  elements.signup.addEventListener('click', async () => {
    const result = await signUpWithEmail(elements.email.value, elements.password.value)
    setMessage(elements.error, result.error, !result.success)
  })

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

  elements.save.addEventListener('click', async () => {
    const mix = getSelectedMix()
    if (!mix) return

    try {
      const meta = JSON.parse(elements.meta.value)
      const wave = elements.wave.value.trim() ? JSON.parse(elements.wave.value) : null
      const audio = {
        driveFileId: elements.driveFileId.value.trim(),
        url: elements.audioUrl.value.trim(),
      }

      await saveMixOverride(mix.id, {
        audio,
        meta,
        wave,
      })

      mix.override = { audio, meta, wave }
      mix.meta = meta
      mix.wave = wave
      setMessage(elements.saveStatus, 'Saved')
    } catch (error) {
      setMessage(elements.saveStatus, error.message, true)
    }
  })
}

function fillMixSelect() {
  const elements = getEditorElements()
  if (!elements.select) return

  elements.select.innerHTML = mixes
    .map((mix, key) => `<option value="${key}">${mix.id} - ${mix.meta?.name || mix.fileName}</option>`)
    .join('')

  selectedKey = elements.select.value || '0'
  renderSelectedMix()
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

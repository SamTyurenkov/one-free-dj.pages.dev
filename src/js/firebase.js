import { initializeApp } from 'firebase/app'
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth'
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  getFirestore,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore'

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
}

const isConfigured = Boolean(firebaseConfig.apiKey && firebaseConfig.projectId)
export const ADMIN_EMAIL = import.meta.env.VITE_ADMIN_EMAIL || 'sam.tyurenkov@gmail.com'

let auth = null
let db = null

if (isConfigured) {
  const app = initializeApp(firebaseConfig)
  auth = getAuth(app)
  db = getFirestore(app)
}

const state = {
  firebaseEnabled: isConfigured,
  user: null,
  isAuthReady: !isConfigured,
  isAdmin: false,
}

const listeners = new Set()

function emitAuthChange() {
  listeners.forEach((listener) => listener({ ...state }))
}

async function loadAdminStatus(user) {
  return user?.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase()
}

if (auth) {
  onAuthStateChanged(auth, async (user) => {
    if (user && !(await loadAdminStatus(user))) {
      await signOut(auth)
      state.user = null
      state.isAdmin = false
      state.isAuthReady = true
      emitAuthChange()
      return
    }

    state.user = user
    state.isAdmin = await loadAdminStatus(user)
    state.isAuthReady = true
    emitAuthChange()
  })
}

function getAuthError(error) {
  switch (error.code) {
    case 'auth/email-already-in-use':
      return 'This email is already registered'
    case 'auth/configuration-not-found':
      return 'Firebase Authentication is not configured for this project. Enable Authentication and the Google provider in Firebase Console.'
    case 'auth/invalid-email':
      return 'Invalid email address'
    case 'auth/operation-not-allowed':
      return 'Email/password accounts are not enabled'
    case 'auth/weak-password':
      return 'Password should be at least 6 characters'
    case 'auth/invalid-credential':
      return 'Invalid email or password'
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed'
    default:
      return error.message || 'Authentication failed'
  }
}

function requireFirebase() {
  if (!auth || !db) {
    throw new Error('Firebase is not configured')
  }
}

async function rejectUnknownUser(user) {
  if (await loadAdminStatus(user)) return null

  await signOut(auth)
  return `Only ${ADMIN_EMAIL} can sign in`
}

export function onAuthChange(listener) {
  listeners.add(listener)
  listener({ ...state })

  return () => listeners.delete(listener)
}

export async function signInWithGoogle() {
  try {
    requireFirebase()
    const credential = await signInWithPopup(auth, new GoogleAuthProvider())
    const error = await rejectUnknownUser(credential.user)
    if (error) return { success: false, error }
    return { success: true }
  } catch (error) {
    return { success: false, error: getAuthError(error) }
  }
}

export async function logout() {
  if (!auth) return
  await signOut(auth)
}

export async function loadMixes() {
  if (!db) return []

  const mixesSnap = await getDocs(collection(db, 'mixes'))
  return mixesSnap.docs
    .map((mixDoc) => ({
      ...mixDoc.data(),
      driveFileId: mixDoc.id,
    }))
    .sort((a, b) => {
      const orderA = Number.isFinite(a.order) ? a.order : 0
      const orderB = Number.isFinite(b.order) ? b.order : 0
      return orderA - orderB || a.driveFileId.localeCompare(b.driveFileId)
    })
}

export async function saveMix(driveFileId, data) {
  requireFirebase()

  if (!state.isAdmin) {
    throw new Error('Only admins can edit mixes')
  }

  await setDoc(doc(db, 'mixes', driveFileId), {
    ...data,
    driveFileId,
    updatedAt: serverTimestamp(),
    updatedBy: state.user.uid,
  }, { merge: true })
}

export async function removeMix(driveFileId) {
  requireFirebase()

  if (!state.isAdmin) {
    throw new Error('Only admins can edit mixes')
  }

  await deleteDoc(doc(db, 'mixes', driveFileId))
}

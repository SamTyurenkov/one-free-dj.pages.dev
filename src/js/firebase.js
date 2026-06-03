import { initializeApp } from 'firebase/app'
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth'
import {
  doc,
  getDoc,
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
  if (!db || !user) return false

  const adminSnap = await getDoc(doc(db, 'admins', user.uid))
  return adminSnap.exists()
}

if (auth) {
  onAuthStateChanged(auth, async (user) => {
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

export function onAuthChange(listener) {
  listeners.add(listener)
  listener({ ...state })

  return () => listeners.delete(listener)
}

export async function signInWithEmail(email, password) {
  try {
    requireFirebase()
    await signInWithEmailAndPassword(auth, email, password)
    return { success: true }
  } catch (error) {
    return { success: false, error: getAuthError(error) }
  }
}

export async function signUpWithEmail(email, password) {
  try {
    requireFirebase()
    await createUserWithEmailAndPassword(auth, email, password)
    return { success: true }
  } catch (error) {
    return { success: false, error: getAuthError(error) }
  }
}

export async function signInWithGoogle() {
  try {
    requireFirebase()
    await signInWithPopup(auth, new GoogleAuthProvider())
    return { success: true }
  } catch (error) {
    return { success: false, error: getAuthError(error) }
  }
}

export async function logout() {
  if (!auth) return
  await signOut(auth)
}

export async function loadMixOverride(mixId) {
  if (!db) return null

  const mixSnap = await getDoc(doc(db, 'mixes', mixId))
  return mixSnap.exists() ? mixSnap.data() : null
}

export async function saveMixOverride(mixId, data) {
  requireFirebase()

  if (!state.isAdmin) {
    throw new Error('Only admins can edit mixes')
  }

  await setDoc(doc(db, 'mixes', mixId), {
    ...data,
    updatedAt: serverTimestamp(),
    updatedBy: state.user.uid,
  }, { merge: true })
}

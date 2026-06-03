const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3'

export function extractDriveFolderId(url) {
  if (!url || typeof url !== 'string') return null

  const match = url.match(/\/folders\/([a-zA-Z0-9_-]+)/)
  return match ? match[1] : null
}

export function extractDriveFileId(value) {
  if (!value || typeof value !== 'string') return null

  const trimmed = value.trim()
  const fileMatch = trimmed.match(/\/file\/d\/([a-zA-Z0-9_-]+)/)
  if (fileMatch) return fileMatch[1]

  try {
    const url = new URL(trimmed)
    return url.searchParams.get('id') || trimmed
  } catch {
    return trimmed
  }
}

export function createDriveAudioUrl(fileId) {
  return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`
}

export async function getAudioFilesFromDriveFolder(folderUrl) {
  const folderId = extractDriveFolderId(folderUrl)
  const apiKey = import.meta.env.VITE_GOOGLE_DRIVE_API_KEY

  if (!folderId) {
    throw new Error('Invalid Google Drive folder URL')
  }

  if (!apiKey) {
    throw new Error('VITE_GOOGLE_DRIVE_API_KEY is required')
  }

  const query = encodeURIComponent(`'${folderId}' in parents and mimeType contains 'audio/' and trashed = false`)
  const fields = encodeURIComponent('files(id,name,mimeType,size,webContentLink)')
  const url = `${DRIVE_API_BASE}/files?q=${query}&fields=${fields}&orderBy=name&key=${apiKey}`
  const response = await fetch(url)

  if (!response.ok) {
    throw new Error(`Google Drive API error: ${response.status} ${response.statusText}`)
  }

  const data = await response.json()

  return data.files.map((file) => ({
    id: file.id,
    name: file.name,
    mimeType: file.mimeType,
    size: file.size,
    url: file.webContentLink || createDriveAudioUrl(file.id),
  }))
}

import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  type Auth,
  type User as FirebaseUser,
} from 'firebase/auth';
import firebaseConfig from '../../../firebase-applet-config.json';
import type { FullBackupBundle } from '../db/repository';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/calendar.events',
];

let cachedAuth: Auth | null = null;
let cachedProvider: GoogleAuthProvider | null = null;

function getFirebaseAuthSafe(): Auth | null {
  if (cachedAuth) return cachedAuth;
  try {
    const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
    cachedAuth = getAuth(app);
    return cachedAuth;
  } catch (err) {
    console.warn('[ViLuong] Firebase Auth init deferred/unavailable:', err);
    return null;
  }
}

function getGoogleProvider(): GoogleAuthProvider {
  if (cachedProvider) return cachedProvider;
  const prov = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    prov.addScope(scope);
  }
  prov.setCustomParameters({ prompt: 'select_account' });
  cachedProvider = prov;
  return prov;
}

// Access token kept strictly in memory (never localStorage or sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export interface GoogleAccountState {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  hasDriveAccess: boolean;
}

export function initGoogleAuth(
  onUpdate: (account: GoogleAccountState | null) => void
): () => void {
  const auth = getFirebaseAuthSafe();
  if (!auth) {
    onUpdate(null);
    return () => undefined;
  }

  void getRedirectResult(auth)
    .then((res) => {
      if (!res) return;
      const credential = GoogleAuthProvider.credentialFromResult(res);
      if (credential?.accessToken) {
        cachedAccessToken = credential.accessToken;
        onUpdate({
          uid: res.user.uid,
          email: res.user.email,
          displayName: res.user.displayName,
          photoURL: res.user.photoURL,
          hasDriveAccess: true,
        });
      }
    })
    .catch(() => undefined);

  try {
    return onAuthStateChanged(auth, (user: FirebaseUser | null) => {
      if (user && cachedAccessToken) {
        onUpdate({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          photoURL: user.photoURL,
          hasDriveAccess: true,
        });
      } else if (!isSigningIn && user) {
        onUpdate({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          photoURL: user.photoURL,
          hasDriveAccess: false,
        });
      } else if (!user) {
        cachedAccessToken = null;
        onUpdate(null);
      }
    });
  } catch {
    onUpdate(null);
    return () => undefined;
  }
}

export async function signInWithGoogleWorkspace(): Promise<GoogleAccountState> {
  const auth = getFirebaseAuthSafe();
  if (!auth) {
    throw new Error('Không thể khởi tạo dịch vụ đăng nhập Google trên thiết bị này.');
  }
  const provider = getGoogleProvider();
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Không nhận được token truy cập Google Drive & Calendar.');
    }
    cachedAccessToken = credential.accessToken;
    return {
      uid: result.user.uid,
      email: result.user.email,
      displayName: result.user.displayName,
      photoURL: result.user.photoURL,
      hasDriveAccess: true,
    };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider);
      throw new Error('Đang chuyển hướng sang trang đăng nhập Google...');
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleWorkspace(): Promise<void> {
  const auth = getFirebaseAuthSafe();
  if (auth) {
    await auth.signOut().catch(() => undefined);
  }
  cachedAccessToken = null;
}

export function getGoogleAccessToken(): string | null {
  return cachedAccessToken;
}

export interface DriveBackupFile {
  id: string;
  name: string;
  modifiedTime: string;
  size?: string;
}

const BACKUP_FOLDER_NAME = 'ViLuong_Business_Backups';

async function ensureBackupFolder(token: string): Promise<string> {
  const query = encodeURIComponent(
    `name = '${BACKUP_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!searchRes.ok) {
    throw new Error(`Lỗi truy vấn Google Drive (${searchRes.status}).`);
  }
  const searchData = (await searchRes.json()) as { files?: Array<{ id: string }> };
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: BACKUP_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    throw new Error(`Không thể tạo thư mục sao lưu trên Drive (${createRes.status}).`);
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function uploadBackupToDrive(bundle: FullBackupBundle): Promise<DriveBackupFile> {
  const token = getGoogleAccessToken();
  if (!token) {
    throw new Error('Vui lòng đăng nhập lại Google để cấp quyền truy cập Drive.');
  }
  const folderId = await ensureBackupFolder(token);
  const fileName = `viluong_backup_${new Date().toISOString().replace(/[:.]/g, '-')}.json`;

  const metadata = {
    name: fileName,
    parents: [folderId],
    mimeType: 'application/json',
  };

  const boundary = 'viluong_multipart_' + Date.now();
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${JSON.stringify(bundle)}\r\n` +
    `--${boundary}--`;

  const res = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,size',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  if (!res.ok) {
    throw new Error(`Sao lưu lên Google Drive thất bại (${res.status}).`);
  }
  return (await res.json()) as DriveBackupFile;
}

export async function listDriveBackups(): Promise<DriveBackupFile[]> {
  const token = getGoogleAccessToken();
  if (!token) {
    throw new Error('Vui lòng đăng nhập Google để xem danh sách sao lưu Drive.');
  }
  const folderId = await ensureBackupFolder(token);
  const query = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&orderBy=modifiedTime desc&fields=files(id,name,modifiedTime,size)`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) {
    throw new Error(`Không thể tải danh sách tệp từ Drive (${res.status}).`);
  }
  const data = (await res.json()) as { files?: DriveBackupFile[] };
  return data.files ?? [];
}

export async function downloadDriveBackup(fileId: string): Promise<FullBackupBundle> {
  const token = getGoogleAccessToken();
  if (!token) {
    throw new Error('Vui lòng đăng nhập Google để tải bản sao lưu.');
  }
  const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    throw new Error(`Không thể tải file sao lưu từ Drive (${res.status}).`);
  }
  return (await res.json()) as FullBackupBundle;
}

export async function createWarrantyCalendarEvent(params: {
  summary: string;
  description: string;
  date: string;
}): Promise<{ id: string; htmlLink?: string }> {
  const token = getGoogleAccessToken();
  if (!token) {
    throw new Error('Vui lòng đăng nhập Google để đồng bộ lịch bảo hành lên Google Calendar.');
  }
  const startDate = params.date.slice(0, 10);
  const endDateObj = new Date(startDate);
  endDateObj.setDate(endDateObj.getDate() + 1);
  const endDate = endDateObj.toISOString().slice(0, 10);

  const res = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      summary: params.summary,
      description: params.description,
      start: { date: startDate },
      end: { date: endDate },
      reminders: { useDefault: true },
    }),
  });
  if (!res.ok) {
    throw new Error(`Không thể tạo sự kiện Google Calendar (${res.status}).`);
  }
  return (await res.json()) as { id: string; htmlLink?: string };
}

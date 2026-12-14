import React, { useEffect, useState } from 'react';
import {
  CloudUpload,
  CloudDownload,
  LogOut,
  Palette,
  Cpu,
  ExternalLink,
  ClipboardPaste,
  RefreshCw,
  Volume2,
  ShieldCheck,
  Database,
  Download,
  Users,
  Activity,
  ChevronDown,
  ChevronUp,
  ImagePlus,
  RotateCcw,
  Trash2,
  Crop,
  Check,
} from 'lucide-react';
import {
  GlassButton,
  GlassModal,
  GlassToggle,
  GlassVolumeSlider,
  THEME_PALETTES,
} from '../glass/LiquidGlassUI';
import defaultBrandLogo from '../../assets/images/brand_logo_viluong_1797144662812.jpg';
import { repository } from '../../core/db/repository';
import { sqliteAdapter } from '../../core/db/sqliteAdapter';
import {
  downloadDriveBackup,
  listDriveBackups,
  uploadBackupToDrive,
  type DriveBackupFile,
  type GoogleAccountState,
} from '../../core/sync/googleWorkspaceSync';
import {
  hasRuntimeBackupProviderKey,
  setRuntimeBackupProviderKey,
  testGeminiServerHealth,
} from '../../core/ai/providerManager';
import {
  getAndroidPermissionsReport,
  openAndroidPermissionSettings,
  requestAllNativePermissions,
  ttsManager,
  VOICE_PRESETS,
  type AndroidPermissionStatus,
} from '../../core/bridge/nativeBridge';
import { appErrorManager, type AppErrorLogEntry } from '../../core/errors/appErrorManager';
import { validateVietnamesePhone } from '../../core/validation/businessValidation';
import { PREVIEW_APK_FEATURE_MATRIX } from '../../core/diagnostics/featureAudit';
import { detectDisplayRefreshRate, type DisplayRefreshHz } from '../../core/ui/displayRefresh';
import type { AIProviderConfig, AppSettings, Employee, SyncLog } from '../../types/domain';

interface Tab9SettingsProps {
  settings: AppSettings;
  googleAccount: GoogleAccountState | null;
  onGoogleLogin: () => Promise<void>;
  onGoogleLogout: () => Promise<void>;
  syncLogs: SyncLog[];
  syncQueueCount: number;
  employees: Employee[];
}

export const Tab9Settings: React.FC<Tab9SettingsProps> = ({
  settings,
  googleAccount,
  onGoogleLogin,
  onGoogleLogout,
  syncLogs,
  syncQueueCount,
  employees,
}) => {
  const [driveFiles, setDriveFiles] = useState<DriveBackupFile[]>([]);
  const [driveStatus, setDriveStatus] = useState('');
  const [confirmRestoreFile, setConfirmRestoreFile] = useState<DriveBackupFile | null>(null);
  const [integrityMsg, setIntegrityMsg] = useState('');

  // AI Provider Diagnostics
  const [aiCheckMsg, setAiCheckMsg] = useState('');
  const [customKeyDrafts, setCustomKeyDrafts] = useState<Record<string, string>>({});

  // Permissions
  const [permissions, setPermissions] = useState<AndroidPermissionStatus[]>([]);
  const [permMsg, setPermMsg] = useState('');

  // Employee quick add
  const [empName, setEmpName] = useState('');
  const [empPhone, setEmpPhone] = useState('');
  const [empPhoneHint, setEmpPhoneHint] = useState('');

  // Unified App Error Log & Feature Parity Audit
  const [errorLogs, setErrorLogs] = useState<AppErrorLogEntry[]>(() => appErrorManager.getLogs());
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [showParityMatrix, setShowParityMatrix] = useState(false);

  // Invoice Print Logo Square Cropper State
  const [cropSourceSrc, setCropSourceSrc] = useState<string | null>(null);
  const [cropZoom, setCropZoom] = useState(1);
  const [cropOffsetX, setCropOffsetX] = useState(0);
  const [cropOffsetY, setCropOffsetY] = useState(0);
  const [cropImgSize, setCropImgSize] = useState<{ w: number; h: number }>({ w: 1, h: 1 });
  const logoInputRef = React.useRef<HTMLInputElement | null>(null);

  const [draftSettings, setDraftSettings] = useState<AppSettings>(settings);
  const [refreshHz, setRefreshHz] = useState<DisplayRefreshHz>(60);
  const saveTimerRef = React.useRef<number | null>(null);

  useEffect(() => {
    setDraftSettings(settings);
  }, [settings]);

  useEffect(() => {
    void getAndroidPermissionsReport().then(setPermissions);
    void detectDisplayRefreshRate().then(setRefreshHz);
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    return appErrorManager.subscribe(() => {
      setErrorLogs([...appErrorManager.getLogs()]);
    });
  }, []);

  const updateSettings = (patch: Partial<AppSettings>, debounceMs = 0) => {
    const next = { ...draftSettings, ...patch };
    setDraftSettings(next);
    if (patch.glassOpacity !== undefined) {
      document.documentElement.style.setProperty(
        '--glass-opacity',
        String(Math.min(0.95, Math.max(0.35, patch.glassOpacity)))
      );
    }
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (debounceMs > 0) {
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        void repository.saveSettings(next);
      }, debounceMs);
    } else {
      void repository.saveSettings(next);
    }
  };

  const handleBackupDrive = async () => {
    if (!googleAccount) {
      const msg = 'Vui lòng nhấn "Sign in with Google" trước khi sao lưu lên Google Drive.';
      setDriveStatus(msg);
      appErrorManager.reportValidation('Google Drive', msg, msg, settings, true);
      return;
    }
    setDriveStatus('Đang đóng gói dữ liệu SQLite và tải lên Google Drive...');
    try {
      const bundle = await repository.exportFullBackup();
      const file = await uploadBackupToDrive(bundle);
      await repository.markSyncQueueFlushed(`Đã sao lưu ${file.name}`);
      setDriveStatus(`Sao lưu thành công lên Google Drive: ${file.name}`);
      const list = await listDriveBackups();
      setDriveFiles(list);
    } catch (err: unknown) {
      const entry = appErrorManager.reportError('Sao lưu Google Drive', err, {
        fallbackAction: 'sao lưu lên Google Drive',
        settings,
      });
      setDriveStatus(entry.userMessage);
    }
  };

  const handleListDrive = async () => {
    if (!googleAccount) {
      const msg = 'Vui lòng đăng nhập Google trước để xem danh sách sao lưu Drive.';
      setDriveStatus(msg);
      appErrorManager.reportValidation('Google Drive', msg, msg, settings, true);
      return;
    }
    setDriveStatus('Đang tải danh sách bản sao lưu từ Google Drive...');
    try {
      const list = await listDriveBackups();
      setDriveFiles(list);
      setDriveStatus(`Tìm thấy ${list.length} bản sao lưu trên Google Drive.`);
    } catch (err: unknown) {
      const entry = appErrorManager.reportError('Danh sách Google Drive', err, {
        fallbackAction: 'tải danh sách sao lưu Drive',
        settings,
      });
      setDriveStatus(entry.userMessage);
    }
  };

  const handleConfirmRestore = async (mode: 'merge_newer' | 'replace_all') => {
    if (!confirmRestoreFile) return;
    setDriveStatus(`Đang tải và khôi phục từ ${confirmRestoreFile.name}...`);
    try {
      const bundle = await downloadDriveBackup(confirmRestoreFile.id);
      const res = await repository.restoreFromBackup(bundle, mode);
      setDriveStatus(
        `Khôi phục hoàn tất: ${res.restoredItems} mục cập nhật, bỏ qua ${res.skippedOlder} bản cũ hơn.`
      );
      setConfirmRestoreFile(null);
    } catch (err: unknown) {
      const entry = appErrorManager.reportError('Khôi phục Drive', err, {
        fallbackAction: 'khôi phục dữ liệu từ Google Drive',
        settings,
      });
      setDriveStatus(entry.userMessage);
    }
  };

  const handleTestAI = async () => {
    setAiCheckMsg('Đang kiểm tra kết nối máy chủ AI...');
    try {
      const res = await testGeminiServerHealth(true, settings.serverBaseUrl);
      setAiCheckMsg(
        res.ok ? res.message : `Lỗi [${res.category || 'unknown'}]: ${res.message}`
      );
      if (!res.ok) {
        appErrorManager.reportError('Kiểm tra kết nối AI', res.message, {
          fallbackAction: 'kiểm tra máy chủ AI',
          settings,
        });
      }
    } catch (err: unknown) {
      const entry = appErrorManager.reportError('Kiểm tra kết nối AI', err, {
        fallbackAction: 'kiểm tra máy chủ AI',
        settings,
      });
      setAiCheckMsg(entry.userMessage);
    }
  };

  const handleResetAIProviders = () => {
    const defaultProviders = settings.aiProviders.map((p) => {
      setRuntimeBackupProviderKey(p.id, '');
      return {
        ...p,
        enabled: p.type === 'gemini_server',
        lastError: undefined,
        lastErrorCategory: undefined,
      };
    });
    setCustomKeyDrafts({});
    updateSettings({ aiProviders: defaultProviders });
    setAiCheckMsg('Đã đặt lại trạng thái nhà cung cấp AI và xóa key dự phòng khỏi bộ nhớ.');
  };

  const handlePasteFromClipboard = async (providerId: string) => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        appErrorManager.reportValidation(
          'Dán API Key',
          'Clipboard đang trống.',
          'Bộ nhớ tạm chưa có khóa kết nối để dán.',
          settings,
          true
        );
        return;
      }
      setCustomKeyDrafts((prev) => ({ ...prev, [providerId]: text.trim() }));
      setRuntimeBackupProviderKey(providerId, text.trim());
      setAiCheckMsg('Đã dán key dự phòng vào bộ nhớ phiên hiện tại (không lưu vào mã nguồn).');
    } catch {
      const msg = 'Trình duyệt không cho phép đọc clipboard tự động. Vui lòng dán trực tiếp vào ô.';
      setAiCheckMsg(msg);
      appErrorManager.reportValidation('Clipboard', msg, msg, settings, false);
    }
  };

  const updateProviderField = (id: string, patch: Partial<AIProviderConfig>) => {
    const next = settings.aiProviders.map((p) => (p.id === id ? { ...p, ...patch } : p));
    updateSettings({ aiProviders: next });
  };

  const handleSignatureUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateSettings({ companySignatureDataUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const handleLogoFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const src = reader.result;
        const img = new Image();
        img.onload = () => {
          setCropImgSize({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
          setCropZoom(1);
          setCropOffsetX(0);
          setCropOffsetY(0);
          setCropSourceSrc(src);
        };
        img.src = src;
      }
    };
    reader.readAsDataURL(file);
  };

  const handleConfirmSquareCrop = () => {
    if (!cropSourceSrc) return;
    const img = new Image();
    img.onload = () => {
      const targetSize = 256;
      const canvas = document.createElement('canvas');
      canvas.width = targetSize;
      canvas.height = targetSize;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const minDim = Math.min(img.naturalWidth, img.naturalHeight);
      const cropSide = minDim / Math.max(1, cropZoom);
      const maxShiftX = Math.max(0, (img.naturalWidth - cropSide) / 2);
      const maxShiftY = Math.max(0, (img.naturalHeight - cropSide) / 2);

      const centerX = img.naturalWidth / 2 - (cropOffsetX / 100) * maxShiftX;
      const centerY = img.naturalHeight / 2 - (cropOffsetY / 100) * maxShiftY;
      const sx = Math.max(0, Math.min(img.naturalWidth - cropSide, centerX - cropSide / 2));
      const sy = Math.max(0, Math.min(img.naturalHeight - cropSide, centerY - cropSide / 2));

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetSize, targetSize);
      ctx.drawImage(img, sx, sy, cropSide, cropSide, 0, 0, targetSize, targetSize);
      const croppedUrl = canvas.toDataURL('image/png', 0.94);
      updateSettings({ companyLogoDataUrl: croppedUrl });
      setCropSourceSrc(null);
    };
    img.src = cropSourceSrc;
  };

  return (
    <div className="space-y-4">
      {/* A. GOOGLE ACCOUNT & DRIVE SYNC & SQLITE INTEGRITY */}
      <div className="liquid-glass-card rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Cài đặt hệ thống
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Tài khoản Google Drive · Giao diện 3D Liquid Glass · AI · Giọng nói · Quyền Android
            </p>
          </div>
          <a
            href="/api/project/export-zip"
            download="vi-luong-business-project.zip"
            className="liquid-glass-active min-h-[40px] px-4 py-2 rounded-xl inline-flex items-center gap-2 text-xs font-semibold"
          >
            <Download className="w-4 h-4 relative z-10" />
            <span className="relative z-10">Xuất ZIP dự án (APK / GitHub)</span>
          </a>
        </div>

        <div className="p-3.5 rounded-2xl bg-white/70 border border-white space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-display font-bold text-sm text-slate-900">
                Tài khoản Google &amp; Sao lưu Drive
              </div>
              <div className="text-xs text-slate-600">
                {googleAccount
                  ? `Đang đăng nhập: ${googleAccount.email} · Hàng đợi đồng bộ: ${syncQueueCount}`
                  : `Chưa đăng nhập Google · Hàng đợi offline: ${syncQueueCount} thay đổi`}
              </div>
            </div>
            {googleAccount ? (
              <GlassButton size="sm" onClick={() => void onGoogleLogout()}>
                <LogOut className="w-4 h-4" />
                Đăng xuất
              </GlassButton>
            ) : (
              <button
                type="button"
                onClick={() => void onGoogleLogin()}
                className="liquid-glass-idle min-h-[42px] px-4 py-2 rounded-xl inline-flex items-center gap-2.5 text-sm font-semibold cursor-pointer"
              >
                <span className="font-bold text-blue-600">G</span>
                <span>Sign in with Google</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <GlassButton size="sm" selected onClick={() => void handleBackupDrive()}>
              <CloudUpload className="w-4 h-4" />
              Sao lưu lên Drive
            </GlassButton>
            <GlassButton size="sm" onClick={() => void handleListDrive()}>
              <CloudDownload className="w-4 h-4" />
              Danh sách bản sao lưu Drive
            </GlassButton>
            <GlassButton
              size="sm"
              onClick={async () => {
                try {
                  const res = await sqliteAdapter.checkIntegrity();
                  setIntegrityMsg(
                    res.ok
                      ? 'Kiểm tra tính toàn vẹn SQLite: OK (dữ liệu nhất quán).'
                      : `Cảnh báo toàn vẹn SQLite: ${res.detail}`
                  );
                } catch (err: unknown) {
                  appErrorManager.reportError('Kiểm tra SQLite', err, {
                    fallbackAction: 'kiểm tra cơ sở dữ liệu SQLite',
                    settings,
                  });
                }
              }}
            >
              <Database className="w-4 h-4" />
              Kiểm tra SQLite
            </GlassButton>
          </div>

          {(driveStatus || integrityMsg) && (
            <div className="text-xs font-medium text-slate-800 bg-white rounded-xl p-2.5 border border-slate-200">
              {driveStatus} {integrityMsg}
            </div>
          )}

          {driveFiles.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {driveFiles.map((f) => (
                <div
                  key={f.id}
                  className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-white border border-slate-200 text-xs"
                >
                  <div>
                    <div className="font-semibold text-slate-900">{f.name}</div>
                    <div className="text-slate-500">
                      {new Date(f.modifiedTime).toLocaleString('vi-VN')}
                    </div>
                  </div>
                  <GlassButton
                    size="sm"
                    selected
                    onClick={() => setConfirmRestoreFile(f)}
                  >
                    Khôi phục bản này
                  </GlassButton>
                </div>
              ))}
            </div>
          )}

          {syncLogs.length > 0 && (
            <div className="pt-2 border-t border-slate-900/10">
              <div className="text-xs font-bold text-slate-700 mb-1.5">
                Lịch sử đồng bộ &amp; thay đổi gần nhất
              </div>
              <div className="max-h-32 overflow-y-auto space-y-1 text-xs text-slate-600">
                {syncLogs.slice(0, 10).map((l) => (
                  <div key={l.id} className="flex justify-between gap-2">
                    <span className="truncate">{l.summary}</span>
                    <span className="font-mono-num shrink-0">
                      {new Date(l.createdAt).toLocaleTimeString('vi-VN')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* B. GIAO DIỆN 3D LIQUID GLASS (8 COLORS + OPACITY + REDUCE MOTION) */}
      <div className="liquid-glass-card rounded-3xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Palette className="w-5 h-5 text-blue-600" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Giao diện 3D Liquid Glass (8 bảng màu)
            </h2>
          </div>
          <span className="text-[11px] font-semibold text-slate-600">
            Tần số quét màn hình: <strong className="text-slate-900">{refreshHz}Hz</strong>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {THEME_PALETTES.map((pal) => (
            <GlassButton
              key={pal.id}
              selected={draftSettings.themeColor === pal.id}
              onClick={() => updateSettings({ themeColor: pal.id })}
              className="justify-start w-full"
            >
              <span
                className="w-4 h-4 rounded-full border border-white/80 shrink-0 shadow-sm"
                style={{ backgroundColor: pal.swatch }}
              />
              <span>{pal.label}</span>
            </GlassButton>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
          <GlassVolumeSlider
            label="Độ mờ / Độ trong suốt kính lỏng"
            min={0.35}
            max={0.95}
            step={0.05}
            value={draftSettings.glassOpacity}
            onChange={(val) => {
              document.documentElement.style.setProperty(
                '--glass-opacity',
                String(Math.min(0.95, Math.max(0.35, val)))
              );
            }}
            onCommit={(val) => updateSettings({ glassOpacity: val }, 0)}
          />
          <GlassToggle
            checked={draftSettings.reduceMotion}
            onChange={(val) => updateSettings({ reduceMotion: val })}
            label="Giảm hoạt ảnh chuyển động"
          />
        </div>

        {/* Company info, signature & print logo for invoice */}
        <div className="space-y-3 pt-2 border-t border-slate-900/10">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <input
              type="text"
              placeholder="Tên đơn vị trên hóa đơn"
              value={draftSettings.companyName}
              onChange={(e) => updateSettings({ companyName: e.target.value }, 240)}
              className="rounded-xl bg-white/90 border border-white px-3 py-2 text-xs font-semibold"
            />
            <input
              type="text"
              placeholder="SĐT cửa hàng"
              value={draftSettings.companyPhone}
              onChange={(e) => updateSettings({ companyPhone: e.target.value }, 240)}
              className="rounded-xl bg-white/90 border border-white px-3 py-2 text-xs font-mono-num"
            />
            <input
              type="text"
              placeholder="Tên người ký (VD: Trần Vĩ Lương)"
              value={draftSettings.invoiceSignerName ?? 'Trần Vĩ Lương'}
              onChange={(e) => updateSettings({ invoiceSignerName: e.target.value }, 240)}
              className="rounded-xl bg-white/90 border border-white px-3 py-2 text-xs font-semibold"
            />
            <label className="liquid-glass-idle min-h-[38px] px-3 py-2 rounded-xl inline-flex items-center justify-center text-xs font-semibold cursor-pointer">
              <span className="relative z-10">Tải ảnh chữ ký hóa đơn</span>
              <input type="file" accept="image/*" onChange={handleSignatureUpload} className="hidden" />
            </label>
          </div>

          {/* Logo in hóa đơn immediately below Signature upload */}
          <div className="p-3 rounded-2xl bg-white/75 border border-white flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-14 h-14 rounded-2xl bg-white border border-slate-200 shadow-sm overflow-hidden flex items-center justify-center shrink-0">
                {draftSettings.companyLogoDataUrl === '__NONE__' ? (
                  <span className="text-[10px] font-semibold text-slate-400 text-center px-1">Đã ẩn</span>
                ) : (
                  <img
                    src={draftSettings.companyLogoDataUrl || defaultBrandLogo}
                    alt="Logo in hóa đơn"
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
              <div className="min-w-0">
                <div className="font-display text-xs sm:text-sm font-bold text-slate-900">
                  Logo in hóa đơn
                </div>
                <div className="text-[11px] text-slate-600">
                  {draftSettings.companyLogoDataUrl === '__NONE__'
                    ? 'Đang tắt hiển thị logo khi in hóa đơn'
                    : draftSettings.companyLogoDataUrl
                      ? 'Đang dùng logo tùy chỉnh (cắt vuông 1:1, lưu đồng bộ Drive)'
                      : 'Đang dùng logo mặc định Vĩ Lương Machinery'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                onChange={handleLogoFileSelected}
                className="hidden"
              />
              <GlassButton
                size="sm"
                selected
                onClick={() => logoInputRef.current?.click()}
              >
                <ImagePlus className="w-4 h-4" />
                {draftSettings.companyLogoDataUrl ? 'Đổi logo' : 'Chọn & Cắt logo'}
              </GlassButton>
              {draftSettings.companyLogoDataUrl !== '__NONE__' && (
                <GlassButton
                  size="sm"
                  onClick={() => updateSettings({ companyLogoDataUrl: '__NONE__' })}
                >
                  <Trash2 className="w-4 h-4" />
                  Xóa logo
                </GlassButton>
              )}
              {draftSettings.companyLogoDataUrl && (
                <GlassButton
                  size="sm"
                  onClick={() => updateSettings({ companyLogoDataUrl: '' })}
                >
                  <RotateCcw className="w-4 h-4" />
                  Khôi phục mặc định
                </GlassButton>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* C. AI PROVIDER MANAGER */}
      <div className="liquid-glass-card rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cpu className="w-5 h-5 text-blue-600" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Nhà cung cấp AI &amp; Dự phòng
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <GlassButton size="sm" selected onClick={() => void handleTestAI()}>
              Kiểm tra kết nối AI
            </GlassButton>
            <GlassButton size="sm" onClick={handleResetAIProviders}>
              <RefreshCw className="w-4 h-4" />
              Đặt lại trạng thái
            </GlassButton>
          </div>
        </div>

        {aiCheckMsg && (
          <div className="text-xs font-medium text-slate-800 bg-white/80 rounded-xl p-2.5 border border-white">
            {aiCheckMsg}
          </div>
        )}

        <div className="p-3 rounded-2xl bg-white/70 border border-white space-y-1.5">
          <label className="block text-xs font-bold text-slate-800">
            Địa chỉ máy chủ Backend cho bản APK (để trống nếu dùng Preview Web hoặc dán Key trực tiếp)
          </label>
          <input
            type="url"
            placeholder="https://ten-app-cua-ban.run.app (tùy chọn khi chạy APK)"
            value={draftSettings.serverBaseUrl ?? ''}
            onChange={(e) => updateSettings({ serverBaseUrl: e.target.value }, 240)}
            className="w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-xs font-mono-num"
          />
        </div>

        <div className="space-y-2.5">
          {settings.aiProviders.map((prov) => (
            <div
              key={prov.id}
              className="p-3.5 rounded-2xl bg-white/75 border border-white space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-semibold text-sm text-slate-900">{prov.name}</div>
                <div className="flex items-center gap-2">
                  <a
                    href={prov.keyPortalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="liquid-glass-idle min-h-[36px] px-3 py-1 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Lấy Key
                  </a>
                  <GlassToggle
                    checked={prov.enabled}
                    onChange={(v) => updateProviderField(prov.id, { enabled: v })}
                    ariaLabel={`Bật tắt ${prov.name}`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={prov.endpoint}
                  disabled={prov.type === 'gemini_server'}
                  onChange={(e) => updateProviderField(prov.id, { endpoint: e.target.value })}
                  placeholder="Endpoint HTTPS"
                  className="rounded-xl bg-white border border-slate-300 px-3 py-2 text-xs disabled:opacity-70"
                />
                <input
                  type="text"
                  value={prov.model}
                  onChange={(e) => updateProviderField(prov.id, { model: e.target.value })}
                  placeholder="Model"
                  className="rounded-xl bg-white border border-slate-300 px-3 py-2 text-xs font-mono-num"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="password"
                  value={customKeyDrafts[prov.id] ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCustomKeyDrafts((prev) => ({ ...prev, [prov.id]: val }));
                    setRuntimeBackupProviderKey(prov.id, val);
                  }}
                  placeholder={
                    prov.type === 'gemini_server'
                      ? 'Dán Gemini Key chạy trực tiếp trên APK (không cần trên Web Preview)'
                      : 'Dán API Key dự phòng (chỉ giữ trong bộ nhớ phiên)'
                  }
                  className="flex-1 min-w-[200px] rounded-xl bg-white border border-slate-300 px-3 py-2 text-xs"
                />
                <GlassButton
                  size="sm"
                  onClick={() => void handlePasteFromClipboard(prov.id)}
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  Dán key đã copy
                </GlassButton>
                {hasRuntimeBackupProviderKey(prov.id) && (
                  <span className="text-[11px] font-semibold text-emerald-700">
                    Đã nạp key phiên này
                  </span>
                )}
              </div>
              {prov.type === 'gemini_server' && (
                <div className="text-[11px] text-slate-600">
                  Web Preview dùng GEMINI_API_KEY của máy chủ. Khi đóng gói APK độc lập, dán key phiên hoặc nhập URL máy chủ ở trên.
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="text-[11px] text-slate-600 bg-white/60 rounded-xl p-2.5 leading-relaxed">
          Phân loại lỗi chuẩn: <strong>401</strong> (Xác thực thất bại) ·{' '}
          <strong>403</strong> (Không có quyền) · <strong>404</strong> (Sai endpoint/model) ·{' '}
          <strong>429</strong> (Rate limit/Quota) · <strong>Timeout</strong> ·{' '}
          <strong>Network</strong> · <strong>5xx</strong> (Lỗi máy chủ). Không đánh đồng lỗi mạng với hết hạn key.
        </div>
      </div>

      {/* D. VOICE & TTS SETTINGS */}
      <div className="liquid-glass-card rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Volume2 className="w-5 h-5 text-blue-600" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Giọng nói TTS Tiếng Việt
            </h2>
          </div>
          <GlassButton
            size="sm"
            selected
            onClick={() =>
              ttsManager.enqueue({
                text: 'Xin chào, đây là Vĩ Lương Business. Doanh thu hôm nay là năm triệu năm trăm nghìn đồng.',
                priority: 'high',
                rate: draftSettings.ttsRate,
                volume: draftSettings.ttsVolume,
                voiceId: draftSettings.ttsVoiceId,
              })
            }
          >
            <Volume2 className="w-4 h-4" />
            Nghe thử giọng
          </GlassButton>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {VOICE_PRESETS.map((v) => (
            <GlassButton
              key={v.id}
              selected={draftSettings.ttsVoiceId === v.id}
              onClick={() => updateSettings({ ttsVoiceId: v.id })}
              className="justify-start w-full"
            >
              {v.label}
            </GlassButton>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          <GlassVolumeSlider
            label="Tốc độ đọc TTS"
            min={0.6}
            max={1.6}
            step={0.05}
            value={draftSettings.ttsRate}
            valueText={`${draftSettings.ttsRate.toFixed(2)}x`}
            onChange={() => undefined}
            onCommit={(val) => updateSettings({ ttsRate: val }, 0)}
          />
          <GlassVolumeSlider
            label="Âm lượng giọng đọc riêng"
            min={0}
            max={1}
            step={0.05}
            value={draftSettings.ttsVolume}
            onChange={() => undefined}
            onCommit={(val) => updateSettings({ ttsVolume: val }, 0)}
          />
        </div>
      </div>

      {/* MULTI-EMPLOYEE / MULTI-DEVICE EXPANSION READINESS */}
      <div className="liquid-glass-card rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Users className="w-5 h-5 text-blue-600" />
          <h2 className="font-display text-base font-bold text-slate-900">
            Nhân viên &amp; Mở rộng đa thiết bị ({employees.length})
          </h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            placeholder="Tên nhân viên"
            value={empName}
            onChange={(e) => setEmpName(e.target.value)}
            className="rounded-xl bg-white/90 border border-white px-3 py-2 text-xs flex-1 min-w-[140px]"
          />
          <input
            type="tel"
            placeholder="SĐT nhân viên"
            value={empPhone}
            onChange={(e) => {
              setEmpPhone(e.target.value);
              if (empPhoneHint) setEmpPhoneHint('');
            }}
            onBlur={() => {
              if (!empPhone.trim()) return;
              const chk = validateVietnamesePhone(empPhone, false);
              if (!chk.valid) {
                setEmpPhoneHint(chk.errorMessage || '');
                appErrorManager.reportValidation('SĐT nhân viên', chk.errorMessage || '', chk.spokenMessage, settings, true);
              }
            }}
            className="rounded-xl bg-white/90 border border-white px-3 py-2 text-xs flex-1 min-w-[130px]"
          />
          <GlassButton
            size="sm"
            selected
            onClick={() => {
              if (!empName.trim()) {
                appErrorManager.reportValidation('Nhân viên', 'Vui lòng nhập tên nhân viên.', 'Anh vui lòng nhập tên nhân viên.', settings, true);
                return;
              }
              const chk = validateVietnamesePhone(empPhone, false);
              if (!chk.valid) {
                setEmpPhoneHint(chk.errorMessage || '');
                appErrorManager.reportValidation('SĐT nhân viên', chk.errorMessage || '', chk.spokenMessage, settings, true);
                return;
              }
              void repository
                .saveEmployee({
                  name: empName.trim(),
                  phone: empPhone.trim(),
                  roleId: 'role-sales',
                  deviceIds: [settings.deviceId],
                  active: true,
                })
                .catch((err: unknown) => {
                  appErrorManager.reportError('Thêm nhân viên', err, { fallbackAction: 'lưu nhân viên', settings });
                });
              setEmpName('');
              setEmpPhone('');
              setEmpPhoneHint('');
            }}
          >
            Thêm nhân viên
          </GlassButton>
        </div>
        {empPhoneHint && <div className="text-[11px] font-semibold text-rose-700">{empPhoneHint}</div>}
        {employees.length > 0 && (
          <div className="divide-y divide-slate-900/10 text-xs">
            {employees.map((e) => (
              <div key={e.id} className="py-2 flex justify-between">
                <span className="font-semibold text-slate-900">{e.name}</span>
                <span className="text-slate-600 font-mono-num">{e.phone}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* E. ANDROID PERMISSIONS */}
      <div className="liquid-glass-card rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-600" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Quyền Android hệ thống
            </h2>
          </div>
          <GlassButton
            size="sm"
            selected
            onClick={() => {
              const res = requestAllNativePermissions();
              setPermMsg(res.message);
              if (!res.requested) {
                appErrorManager.reportUnsupportedOnPreview('Cấp quyền hệ thống Android', settings, true);
              }
              window.setTimeout(() => {
                void getAndroidPermissionsReport().then(setPermissions);
              }, 1200);
            }}
          >
            Cấp nhanh quyền APK
          </GlassButton>
        </div>
        {permMsg && (
          <div className="text-xs font-medium text-slate-800 bg-white/80 rounded-xl p-2.5 border border-white">
            {permMsg}
          </div>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {permissions.map((perm) => (
            <div
              key={perm.key}
              className="p-3 rounded-2xl bg-white/75 border border-white flex items-center justify-between gap-2"
            >
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 truncate">{perm.label}</div>
                <div className="text-[11px] text-slate-600">
                  Trạng thái:{' '}
                  <strong
                    className={
                      perm.status === 'granted'
                        ? 'text-emerald-700'
                        : perm.status === 'denied'
                          ? 'text-rose-700'
                          : 'text-amber-700'
                    }
                  >
                    {perm.status === 'granted'
                      ? 'Đã cấp'
                      : perm.status === 'denied'
                        ? 'Từ chối'
                        : perm.status === 'prompt'
                          ? 'Chờ cấp quyền'
                          : 'Cần bản APK Android'}
                  </strong>
                </div>
              </div>
              <GlassButton
                size="sm"
                onClick={() => {
                  const res = openAndroidPermissionSettings(perm.settingsAction);
                  setPermMsg(res.message);
                  if (!res.openedNative) {
                    appErrorManager.reportUnsupportedOnPreview(`Mở cài đặt (${perm.label})`, settings, true);
                  }
                }}
              >
                Mở cài đặt
              </GlassButton>
            </div>
          ))}
        </div>
      </div>

      {/* F. DIAGNOSTIC LOGS & PREVIEW-VS-APK FEATURE PARITY MATRIX */}
      <div className="liquid-glass-card rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-blue-600" />
            <h2 className="font-display text-base font-bold text-slate-900">
              Nhật ký lỗi &amp; Đối chiếu Preview / APK
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <GlassButton size="sm" selected={showDiagnostics} onClick={() => setShowDiagnostics((v) => !v)}>
              {showDiagnostics ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              Nhật ký lỗi ({errorLogs.length})
            </GlassButton>
            <GlassButton size="sm" selected={showParityMatrix} onClick={() => setShowParityMatrix((v) => !v)}>
              {showParityMatrix ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              Bảng đối chiếu Preview vs APK ({PREVIEW_APK_FEATURE_MATRIX.length})
            </GlassButton>
          </div>
        </div>

        {showDiagnostics && (
          <div className="p-3 rounded-2xl bg-white/80 border border-white space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-800">
              <span>Lịch sử cảnh báo &amp; lỗi gần nhất</span>
              {errorLogs.length > 0 && (
                <GlassButton size="sm" onClick={() => appErrorManager.clearLogs()}>
                  Xóa nhật ký
                </GlassButton>
              )}
            </div>
            {errorLogs.length === 0 ? (
              <div className="text-xs text-slate-500">Chưa ghi nhận lỗi nào trong phiên làm việc này.</div>
            ) : (
              <div className="space-y-1.5 max-h-56 overflow-y-auto text-xs">
                {errorLogs.map((log) => (
                  <div key={log.id} className="p-2 rounded-xl bg-white border border-slate-200 space-y-0.5">
                    <div className="flex justify-between font-bold text-slate-900">
                      <span>[{log.scope}] {log.userTitle}</span>
                      <span className="font-mono-num text-[11px] text-slate-500">
                        {new Date(log.occurredAt).toLocaleTimeString('vi-VN')}
                      </span>
                    </div>
                    <div className="text-slate-700">{log.userMessage}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {showParityMatrix && (
          <div className="space-y-1.5 max-h-72 overflow-y-auto text-xs">
            {PREVIEW_APK_FEATURE_MATRIX.map((row) => (
              <div key={row.id} className="p-2.5 rounded-2xl bg-white/85 border border-white flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-slate-900">{row.feature} · <span className="text-sky-700">{row.tab}</span></div>
                  <div className="text-[11px] text-slate-600">{row.mechanism}</div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0 font-semibold">
                  <span className={`px-2 py-0.5 rounded-full text-[11px] ${
                    row.previewStatus === 'preview_supported'
                      ? 'bg-emerald-100 text-emerald-800'
                      : row.previewStatus === 'hybrid'
                        ? 'bg-sky-100 text-sky-800'
                        : 'bg-amber-100 text-amber-800'
                  }`}>
                    {row.previewStatus === 'preview_supported' ? 'Preview: Chạy thực' : row.previewStatus === 'hybrid' ? 'Preview: Tùy thiết bị' : 'Chỉ APK'}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] bg-emerald-100 text-emerald-800">
                    APK: {row.apkStatus === 'supported' ? 'Đầy đủ' : 'Cần cấp quyền'}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Restore Confirmation Modal */}
      <GlassModal
        open={Boolean(confirmRestoreFile)}
        title="Xác nhận khôi phục dữ liệu từ Drive"
        onClose={() => setConfirmRestoreFile(null)}
        maxWidthClass="max-w-md"
      >
        {confirmRestoreFile && (
          <div className="space-y-4">
            <p className="text-sm text-slate-800">
              Bạn sắp khôi phục dữ liệu từ bản sao lưu <strong>{confirmRestoreFile.name}</strong>.
              Chọn chế độ khôi phục an toàn:
            </p>
            <div className="flex flex-col gap-2">
              <GlassButton selected onClick={() => void handleConfirmRestore('merge_newer')}>
                Gộp thông minh (Không ghi đè dữ liệu mới hơn)
              </GlassButton>
              <GlassButton onClick={() => void handleConfirmRestore('replace_all')}>
                Thay thế toàn bộ dữ liệu hiện tại
              </GlassButton>
              <GlassButton onClick={() => setConfirmRestoreFile(null)}>Hủy</GlassButton>
            </div>
          </div>
        )}
      </GlassModal>

      {/* Square Logo Cropper Modal */}
      <GlassModal
        open={Boolean(cropSourceSrc)}
        title="Cắt vuông Logo in hóa đơn (1:1)"
        onClose={() => setCropSourceSrc(null)}
        maxWidthClass="max-w-md"
      >
        {cropSourceSrc && (
          <div className="space-y-4">
            <div className="flex justify-center">
              <div className="relative w-60 h-60 rounded-2xl overflow-hidden border-2 border-blue-500 bg-white shadow-inner">
                <img
                  src={cropSourceSrc}
                  alt="Xem trước cắt logo"
                  className="w-full h-full object-cover select-none pointer-events-none"
                  style={{
                    transform: `translate(${cropOffsetX * 0.4}%, ${cropOffsetY * 0.4}%) scale(${cropZoom})`,
                    transformOrigin: 'center center',
                  }}
                />
                <div className="absolute inset-0 border border-dashed border-white/80 pointer-events-none" />
              </div>
            </div>

            <div className="space-y-2">
              <GlassVolumeSlider
                label="Phóng to / Thu nhỏ"
                min={1}
                max={3}
                step={0.05}
                value={cropZoom}
                valueText={`${cropZoom.toFixed(2)}x`}
                onChange={setCropZoom}
              />
              {cropImgSize.w !== cropImgSize.h || cropZoom > 1 ? (
                <div className="grid grid-cols-2 gap-2">
                  <GlassVolumeSlider
                    label="Dịch ngang"
                    min={-100}
                    max={100}
                    step={5}
                    value={cropOffsetX}
                    valueText={`${cropOffsetX}%`}
                    onChange={setCropOffsetX}
                  />
                  <GlassVolumeSlider
                    label="Dịch dọc"
                    min={-100}
                    max={100}
                    step={5}
                    value={cropOffsetY}
                    valueText={`${cropOffsetY}%`}
                    onChange={setCropOffsetY}
                  />
                </div>
              ) : null}
            </div>

            <div className="flex justify-end gap-2">
              <GlassButton onClick={() => setCropSourceSrc(null)}>Hủy</GlassButton>
              <GlassButton selected onClick={handleConfirmSquareCrop}>
                <Crop className="w-4 h-4" />
                <Check className="w-4 h-4" />
                Lưu Logo vuông
              </GlassButton>
            </div>
          </div>
        )}
      </GlassModal>
    </div>
  );
};

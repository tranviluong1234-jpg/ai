import React from 'react';
import type { NotificationCategory, TabId } from '../../types/domain';

interface IconProps {
  className?: string;
}

export const SilverStudioMic3D: React.FC<IconProps> = ({ className = 'w-14 h-14' }) => (
  <svg viewBox="0 0 64 64" className={className} fill="none">
    <defs>
      <linearGradient id="micBodyGrad" x1="20" y1="10" x2="44" y2="42" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFFFFF" />
        <stop offset="45%" stopColor="#E2E8F0" />
        <stop offset="100%" stopColor="#94A3B8" />
      </linearGradient>
      <linearGradient id="micStandGrad" x1="16" y1="28" x2="48" y2="56" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#F8FAFC" />
        <stop offset="50%" stopColor="#CBD5E1" />
        <stop offset="100%" stopColor="#64748B" />
      </linearGradient>
      <linearGradient id="micShadowRing" x1="24" y1="14" x2="40" y2="38" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#1E293B" stopOpacity="0.65" />
        <stop offset="100%" stopColor="#475569" stopOpacity="0.35" />
      </linearGradient>
    </defs>
    {/* Metallic retro capsule head */}
    <rect x="22" y="10" width="20" height="29" rx="10" fill="url(#micBodyGrad)" stroke="#FFFFFF" strokeWidth="1.4" />
    {/* Studio grille vents */}
    <rect x="25.5" y="15.5" width="5.5" height="2.2" rx="1.1" fill="url(#micShadowRing)" />
    <rect x="33" y="15.5" width="5.5" height="2.2" rx="1.1" fill="url(#micShadowRing)" />
    <rect x="25.5" y="20" width="5.5" height="2.2" rx="1.1" fill="url(#micShadowRing)" />
    <rect x="33" y="20" width="5.5" height="2.2" rx="1.1" fill="url(#micShadowRing)" />
    <rect x="25.5" y="24.5" width="5.5" height="2.2" rx="1.1" fill="url(#micShadowRing)" />
    <rect x="33" y="24.5" width="5.5" height="2.2" rx="1.1" fill="url(#micShadowRing)" />
    <rect x="25.5" y="29" width="13" height="2" rx="1" fill="url(#micShadowRing)" />
    {/* Specular highlight */}
    <path d="M25.5 14.5C27 12.2 31 11.5 34 12" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" opacity="0.9" />
    {/* Cradle arc & stem */}
    <path
      d="M17.5 29.5V32C17.5 40 24 46.5 32 46.5C40 46.5 46.5 40 46.5 32V29.5"
      stroke="url(#micStandGrad)"
      strokeWidth="3.8"
      strokeLinecap="round"
    />
    <path d="M32 46.5V54" stroke="url(#micStandGrad)" strokeWidth="4" strokeLinecap="round" />
    <rect x="22" y="53" width="20" height="4.2" rx="2.1" fill="url(#micStandGrad)" />
  </svg>
);

export const TabIcon3D: React.FC<{ tabId: TabId; active?: boolean; className?: string }> = ({
  tabId,
  className = 'w-7 h-7',
}) => {
  switch (tabId) {
    case 'overview':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <defs>
            <linearGradient id="ovBg" x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#60A5FA" />
              <stop offset="100%" stopColor="#1D4ED8" />
            </linearGradient>
            <linearGradient id="ovBar1" x1="0" y1="22" x2="0" y2="36" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="100%" stopColor="#F59E0B" />
            </linearGradient>
            <linearGradient id="ovBar2" x1="0" y1="14" x2="0" y2="36" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#6EE7B7" />
              <stop offset="100%" stopColor="#059669" />
            </linearGradient>
            <linearGradient id="ovBar3" x1="0" y1="10" x2="0" y2="36" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#DBEAFE" />
            </linearGradient>
          </defs>
          <rect x="4" y="4" width="40" height="40" rx="13" fill="url(#ovBg)" />
          <path d="M6 12C6 8.5 8.5 6 12 6H36C39.5 6 42 8.5 42 12V19C32 23 16 23 6 19V12Z" fill="white" fillOpacity="0.28" />
          <rect x="11" y="23" width="6.5" height="13" rx="3" fill="url(#ovBar1)" />
          <rect x="20.75" y="16" width="6.5" height="20" rx="3" fill="url(#ovBar2)" />
          <rect x="30.5" y="11" width="6.5" height="25" rx="3" fill="url(#ovBar3)" />
        </svg>
      );

    case 'orders':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <defs>
            <linearGradient id="ordBag" x1="8" y1="14" x2="40" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#34D399" />
              <stop offset="55%" stopColor="#10B981" />
              <stop offset="100%" stopColor="#047857" />
            </linearGradient>
            <linearGradient id="ordTag" x1="20" y1="22" x2="34" y2="36" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FDE047" />
              <stop offset="100%" stopColor="#F97316" />
            </linearGradient>
          </defs>
          <path d="M16 16V13C16 8.58 19.58 5 24 5C28.42 5 32 8.58 32 13V16" stroke="#065F46" strokeWidth="4" strokeLinecap="round" />
          <rect x="7" y="14" width="34" height="29" rx="9" fill="url(#ordBag)" />
          <path d="M9 17C9 15.3 10.3 14 12 14H36C37.7 14 39 15.3 39 17V24C30 27 18 27 9 24V17Z" fill="white" fillOpacity="0.32" />
          <circle cx="17" cy="20" r="2.2" fill="#ECFDF5" />
          <circle cx="31" cy="20" r="2.2" fill="#ECFDF5" />
          <path d="M17 30L22 35L32 25" stroke="url(#ordTag)" strokeWidth="4.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'customers':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <defs>
            <linearGradient id="cusBg" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FBBF24" />
              <stop offset="100%" stopColor="#EA580C" />
            </linearGradient>
          </defs>
          <rect x="4" y="4" width="40" height="40" rx="13" fill="url(#cusBg)" />
          <path d="M6 12C6 8.5 8.5 6 12 6H36C39.5 6 42 8.5 42 12V18C32 22 16 22 6 18V12Z" fill="white" fillOpacity="0.28" />
          <circle cx="20" cy="18" r="5.5" fill="#FFFBEB" />
          <path d="M10.5 34.5C10.5 29.2 14.8 25.5 20 25.5C25.2 25.5 29.5 29.2 29.5 34.5V36H10.5V34.5Z" fill="#FFFBEB" />
          <circle cx="32.5" cy="20" r="4" fill="#FDE68A" />
          <path d="M29.5 36H38.5V34C38.5 30.2 35.8 27.4 32.3 27" stroke="#FDE68A" strokeWidth="3.5" strokeLinecap="round" />
        </svg>
      );

    case 'inventory':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <defs>
            <linearGradient id="invTop" x1="8" y1="6" x2="40" y2="22" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#67E8F9" />
              <stop offset="100%" stopColor="#06B6D4" />
            </linearGradient>
            <linearGradient id="invLeft" x1="6" y1="16" x2="24" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0284C7" />
              <stop offset="100%" stopColor="#0369A1" />
            </linearGradient>
            <linearGradient id="invRight" x1="24" y1="16" x2="42" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#0284C7" />
            </linearGradient>
          </defs>
          <path d="M24 5L41 14L24 23L7 14L24 5Z" fill="url(#invTop)" />
          <path d="M7 14L24 23V42L7 33V14Z" fill="url(#invLeft)" />
          <path d="M41 14L24 23V42L41 33V14Z" fill="url(#invRight)" />
          <path d="M15.5 9.5L32.5 18.5" stroke="#FEF08A" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M24 5L41 14L24 23L7 14L24 5Z" fill="white" fillOpacity="0.18" />
        </svg>
      );

    case 'assistant':
      return (
        <svg viewBox="0 0 56 56" className={className} fill="none">
          <defs>
            <radialGradient id="aiOrb" cx="36%" cy="24%" r="72%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="28%" stopColor="#BAE6FD" />
              <stop offset="66%" stopColor="#38BDF8" />
              <stop offset="100%" stopColor="#0284C7" />
            </radialGradient>
            <linearGradient id="aiGloss" x1="14" y1="6" x2="42" y2="28" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="orbMicSilver" x1="20" y1="14" x2="36" y2="42" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="55%" stopColor="#E2E8F0" />
              <stop offset="100%" stopColor="#94A3B8" />
            </linearGradient>
          </defs>
          <circle cx="28" cy="28" r="24" fill="url(#aiOrb)" stroke="#FFFFFF" strokeWidth="2.2" />
          <ellipse cx="26" cy="14" rx="13" ry="6" fill="url(#aiGloss)" />
          {/* 3D Silver Studio Mic matching user reference */}
          <rect x="22" y="13.5" width="12" height="17.5" rx="6" fill="url(#orbMicSilver)" stroke="#FFFFFF" strokeWidth="1" />
          <rect x="24.2" y="17.2" width="3.2" height="1.5" rx="0.7" fill="#475569" fillOpacity="0.65" />
          <rect x="28.6" y="17.2" width="3.2" height="1.5" rx="0.7" fill="#475569" fillOpacity="0.65" />
          <rect x="24.2" y="20.4" width="3.2" height="1.5" rx="0.7" fill="#475569" fillOpacity="0.65" />
          <rect x="28.6" y="20.4" width="3.2" height="1.5" rx="0.7" fill="#475569" fillOpacity="0.65" />
          <rect x="24.2" y="23.6" width="7.6" height="1.5" rx="0.7" fill="#475569" fillOpacity="0.65" />
          <path d="M18.5 26.5V28.5C18.5 33.8 22.8 38 28 38C33.2 38 37.5 33.8 37.5 28.5V26.5" stroke="#F8FAFC" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M28 38V43M22 43H34" stroke="#F8FAFC" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      );

    case 'web':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <defs>
            <radialGradient id="webGlobe" cx="32%" cy="28%" r="75%">
              <stop offset="0%" stopColor="#C4B5FD" />
              <stop offset="48%" stopColor="#6366F1" />
              <stop offset="100%" stopColor="#4338CA" />
            </radialGradient>
          </defs>
          <circle cx="24" cy="24" r="20" fill="url(#webGlobe)" />
          <ellipse cx="24" cy="24" rx="9" ry="19.5" stroke="#E0E7FF" strokeWidth="2.4" />
          <path d="M5 24H43" stroke="#E0E7FF" strokeWidth="2.4" />
          <path d="M8.5 15.5C13.5 17.5 34.5 17.5 39.5 15.5" stroke="#A5F3FC" strokeWidth="2.2" />
          <path d="M8.5 32.5C13.5 30.5 34.5 30.5 39.5 32.5" stroke="#A5F3FC" strokeWidth="2.2" />
          <ellipse cx="18" cy="14" rx="7" ry="3.8" transform="rotate(-22 18 14)" fill="white" fillOpacity="0.45" />
        </svg>
      );

    case 'notifications':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <defs>
            <linearGradient id="bellGold" x1="12" y1="8" x2="36" y2="40" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="45%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#D97706" />
            </linearGradient>
            <linearGradient id="bellBg" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FB7185" />
              <stop offset="100%" stopColor="#E11D48" />
            </linearGradient>
          </defs>
          <rect x="4" y="4" width="40" height="40" rx="13" fill="url(#bellBg)" />
          <path d="M6 12C6 8.5 8.5 6 12 6H36C39.5 6 42 8.5 42 12V18C32 22 16 22 6 18V12Z" fill="white" fillOpacity="0.28" />
          <path
            d="M24 10C18.5 10 14.5 14.2 14.5 19.5V26.5L11.5 31.5H36.5L33.5 26.5V19.5C33.5 14.2 29.5 10 24 10Z"
            fill="url(#bellGold)"
          />
          <circle cx="24" cy="35" r="3.2" fill="#FEF3C7" />
        </svg>
      );

    case 'history':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <defs>
            <linearGradient id="hisBg" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#2DD4BF" />
              <stop offset="100%" stopColor="#0F766E" />
            </linearGradient>
          </defs>
          <rect x="4" y="4" width="40" height="40" rx="13" fill="url(#hisBg)" />
          <path d="M6 12C6 8.5 8.5 6 12 6H36C39.5 6 42 8.5 42 12V18C32 22 16 22 6 18V12Z" fill="white" fillOpacity="0.26" />
          <circle cx="24" cy="25" r="11.5" fill="#F0FDFA" />
          <path d="M24 18V25.5L29 28.5" stroke="#0F766E" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M12.5 15L10.5 20.5L16 19" stroke="#FEF08A" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );

    case 'settings':
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none">
          <defs>
            <linearGradient id="setBg" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#94A3B8" />
              <stop offset="100%" stopColor="#334155" />
            </linearGradient>
            <linearGradient id="setGear" x1="12" y1="12" x2="36" y2="36" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="100%" stopColor="#CBD5E1" />
            </linearGradient>
          </defs>
          <rect x="4" y="4" width="40" height="40" rx="13" fill="url(#setBg)" />
          <path d="M6 12C6 8.5 8.5 6 12 6H36C39.5 6 42 8.5 42 12V18C32 22 16 22 6 18V12Z" fill="white" fillOpacity="0.24" />
          <path
            d="M24 12L26.6 15.2L30.8 14.2L31.4 18.4L35.4 19.9L33.8 23.9L35.6 27.8L31.6 29.4L31 33.6L26.8 32.8L24 36L21.2 32.8L17 33.6L16.4 29.4L12.4 27.8L14.2 23.9L12.6 19.9L16.6 18.4L17.2 14.2L21.4 15.2L24 12Z"
            fill="url(#setGear)"
          />
          <circle cx="24" cy="24" r="4.5" fill="#3B82F6" />
        </svg>
      );
  }
};

export const ContactsIcon3D: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 40 40" className={className} fill="none">
    <defs>
      <linearGradient id="cntBook" x1="6" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#38BDF8" />
        <stop offset="100%" stopColor="#2563EB" />
      </linearGradient>
    </defs>
    <rect x="6" y="4" width="27" height="32" rx="7" fill="url(#cntBook)" />
    <rect x="31" y="9" width="4" height="6" rx="1.5" fill="#F59E0B" />
    <rect x="31" y="17" width="4" height="6" rx="1.5" fill="#10B981" />
    <rect x="31" y="25" width="4" height="6" rx="1.5" fill="#F43F5E" />
    <circle cx="19.5" cy="15.5" r="4.5" fill="#FFFFFF" />
    <path d="M12 28C12 24.2 15.3 21.5 19.5 21.5C23.7 21.5 27 24.2 27 28V29.5H12V28Z" fill="#FFFFFF" />
  </svg>
);

export const GMapIcon3D: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 40 40" className={className} fill="none">
    <path d="M20 3C13.1 3 7.5 8.6 7.5 15.5C7.5 24.8 20 37 20 37C20 37 32.5 24.8 32.5 15.5C32.5 8.6 26.9 3 20 3Z" fill="#EA4335" />
    <path d="M20 3C13.1 3 7.5 8.6 7.5 15.5C7.5 18.8 9.2 22.4 11.7 25.8L20 15.5V3Z" fill="#4285F4" />
    <path d="M11.7 25.8C15.1 30.6 20 37 20 37L28.3 25.8L20 15.5L11.7 25.8Z" fill="#34A853" />
    <path d="M20 3V15.5L32.5 15.5C32.5 8.6 26.9 3 20 3Z" fill="#FBBC05" />
    <circle cx="20" cy="15.5" r="5.2" fill="#FFFFFF" />
  </svg>
);

export const ZaloIcon3D: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 40 40" className={className} fill="none">
    <defs>
      <linearGradient id="zaloG" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#38BDF8" />
        <stop offset="100%" stopColor="#0068FF" />
      </linearGradient>
    </defs>
    <rect x="3" y="3" width="34" height="34" rx="11" fill="url(#zaloG)" />
    <path d="M8 10C8 7.5 10 5.5 12.5 5.5H27.5C30 5.5 32 7.5 32 10V15C24 18 16 18 8 15V10Z" fill="white" fillOpacity="0.25" />
    <path d="M10.5 29.5L13.2 26C10.8 24.4 9.5 22 9.5 19.3C9.5 14.3 14.2 10.5 20.2 10.5C26.2 10.5 30.8 14.3 30.8 19.3C30.8 24.3 26.2 28.2 20.2 28.2C18.5 28.2 16.9 27.9 15.5 27.3L10.5 29.5Z" fill="#FFFFFF" />
    <text x="20" y="22" textAnchor="middle" fill="#0068FF" fontSize="9.5" fontWeight="900" fontFamily="system-ui, sans-serif">
      Zalo
    </text>
  </svg>
);

export const PhoneCallIcon3D: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 40 40" className={className} fill="none">
    <defs>
      <linearGradient id="callG" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#4ADE80" />
        <stop offset="100%" stopColor="#15803D" />
      </linearGradient>
    </defs>
    <rect x="3" y="3" width="34" height="34" rx="11" fill="url(#callG)" />
    <path d="M8 10C8 7.5 10 5.5 12.5 5.5H27.5C30 5.5 32 7.5 32 10V14C24 17 16 17 8 14V10Z" fill="white" fillOpacity="0.28" />
    <path
      d="M14.2 11.4L17.4 13.8C18.1 14.3 18.2 15.3 17.7 16L16.2 18.1C17.4 20.4 19.6 22.6 21.9 23.8L24 22.3C24.7 21.8 25.7 21.9 26.2 22.6L28.6 25.8C29.1 26.5 28.9 27.5 28.2 28C26.5 29.3 24.1 29.8 21.7 28.9C17.1 27.1 12.9 22.9 11.1 18.3C10.2 15.9 10.7 13.5 12 11.8C12.5 11.1 13.5 10.9 14.2 11.4Z"
      fill="#FFFFFF"
    />
  </svg>
);

export const MediaUploadIcon3D: React.FC<IconProps> = ({ className = 'w-6 h-6' }) => (
  <svg viewBox="0 0 40 40" className={className} fill="none">
    <defs>
      <linearGradient id="camG" x1="4" y1="4" x2="36" y2="36" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#F472B6" />
        <stop offset="55%" stopColor="#8B5CF6" />
        <stop offset="100%" stopColor="#4F46E5" />
      </linearGradient>
    </defs>
    <rect x="3" y="3" width="34" height="34" rx="11" fill="url(#camG)" />
    <rect x="8" y="12" width="24" height="17" rx="4.5" fill="#FFFFFF" fillOpacity="0.92" />
    <circle cx="15" cy="18" r="2.3" fill="#F59E0B" />
    <path d="M10.5 26.5L16.5 20.5L21 24.8L25 21L29.5 26.5H10.5Z" fill="#6366F1" />
    <circle cx="29" cy="11" r="5" fill="#10B981" stroke="#FFFFFF" strokeWidth="1.5" />
    <path d="M27.6 9.3L31.4 11L27.6 12.7V9.3Z" fill="#FFFFFF" />
  </svg>
);

export const CashIcon3D: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 36 36" className={className} fill="none">
    <rect x="2" y="7" width="32" height="22" rx="6" fill="#10B981" />
    <rect x="5" y="10" width="26" height="16" rx="3.5" fill="#A7F3D0" fillOpacity="0.35" stroke="#ECFDF5" strokeWidth="1.4" />
    <circle cx="18" cy="18" r="4.5" fill="#FEF08A" />
    <text x="18" y="20.5" textAnchor="middle" fill="#065F46" fontSize="7" fontWeight="900">đ</text>
  </svg>
);

export const BankTransferIcon3D: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 36 36" className={className} fill="none">
    <defs>
      <linearGradient id="btG" x1="2" y1="4" x2="34" y2="32" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#38BDF8" />
        <stop offset="100%" stopColor="#1D4ED8" />
      </linearGradient>
    </defs>
    <rect x="2" y="5" width="32" height="26" rx="6" fill="url(#btG)" />
    <rect x="2" y="10" width="32" height="4.5" fill="#0F172A" fillOpacity="0.4" />
    <rect x="6" y="18" width="9" height="6" rx="1.5" fill="#FDE047" />
    <path d="M20 22H30M30 22L27 19M30 22L27 25" stroke="#FFFFFF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const GpsLocateIcon3D: React.FC<IconProps> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 36 36" className={className} fill="none">
    <circle cx="18" cy="18" r="15" fill="#0EA5E9" fillOpacity="0.18" stroke="#0284C7" strokeWidth="2.2" />
    <circle cx="18" cy="18" r="6" fill="#0284C7" stroke="#FFFFFF" strokeWidth="2" />
    <path d="M18 3V8M18 28V33M3 18H8M28 18H33" stroke="#0284C7" strokeWidth="2.6" strokeLinecap="round" />
  </svg>
);

export const NotificationAppIcon3D: React.FC<{
  packageName?: string;
  category?: NotificationCategory;
  appName?: string;
  className?: string;
}> = ({ packageName = '', category = 'other', appName = '', className = 'w-9 h-9' }) => {
  const pkg = packageName.toLowerCase();
  const label = appName.toLowerCase();

  if (pkg.includes('zalo') || category === 'zalo' || label.includes('zalo')) {
    return (
      <svg viewBox="0 0 44 44" className={className} fill="none">
        <defs>
          <linearGradient id="nzalo" x1="4" y1="4" x2="40" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#0068FF" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="40" height="40" rx="12" fill="url(#nzalo)" />
        <path d="M10 32.5L13.5 28.5C10.7 26.6 9 23.8 9 20.6C9 14.8 14.8 10.5 22 10.5C29.2 10.5 35 14.8 35 20.6C35 26.4 29.2 30.8 22 30.8C20 30.8 18 30.4 16.3 29.7L10 32.5Z" fill="#FFFFFF" />
        <text x="22" y="23.5" textAnchor="middle" fill="#0068FF" fontSize="10.5" fontWeight="900" fontFamily="system-ui, sans-serif">
          Zalo
        </text>
      </svg>
    );
  }

  if (pkg.includes('orca') || pkg.includes('messenger') || category === 'messenger' || label.includes('messenger')) {
    return (
      <svg viewBox="0 0 44 44" className={className} fill="none">
        <defs>
          <linearGradient id="nmsg" x1="6" y1="40" x2="38" y2="4" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0099FF" />
            <stop offset="55%" stopColor="#A033FF" />
            <stop offset="100%" stopColor="#FF5280" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="40" height="40" rx="12" fill="#FFFFFF" />
        <path
          d="M22 8C13.7 8 7 14.2 7 21.8C7 26.1 9.2 30 12.6 32.5V37.2L17.1 34.7C18.7 35.1 20.3 35.4 22 35.4C30.3 35.4 37 29.2 37 21.6C37 14.2 30.3 8 22 8Z"
          fill="url(#nmsg)"
        />
        <path d="M13.5 25L19.5 18.6L23.6 22.1L30.2 18.6L24.2 25L20.1 21.5L13.5 25Z" fill="#FFFFFF" />
      </svg>
    );
  }

  if (pkg.includes('messaging') || pkg.includes('mms') || category === 'sms' || label.includes('tin nhắn') || label.includes('sms')) {
    return (
      <svg viewBox="0 0 44 44" className={className} fill="none">
        <defs>
          <linearGradient id="nsms" x1="4" y1="4" x2="40" y2="40" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#4ADE80" />
            <stop offset="100%" stopColor="#16A34A" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="40" height="40" rx="12" fill="url(#nsms)" />
        <path d="M10 14C10 11.8 11.8 10 14 10H30C32.2 10 34 11.8 34 14V25C34 27.2 32.2 29 30 29H18L11.5 34.5V29C10.6 28.1 10 26.6 10 25V14Z" fill="#FFFFFF" />
        <circle cx="17" cy="19.5" r="2" fill="#16A34A" />
        <circle cx="22" cy="19.5" r="2" fill="#16A34A" />
        <circle cx="27" cy="19.5" r="2" fill="#16A34A" />
      </svg>
    );
  }

  if (pkg.includes('vcb') || pkg.includes('vietcombank') || label.includes('vcb') || label.includes('vietcombank')) {
    return (
      <svg viewBox="0 0 44 44" className={className} fill="none">
        <rect x="2" y="2" width="40" height="40" rx="12" fill="#006A3D" />
        <path d="M13 13H21L26 24L31 13H35L27 32H24L13 13Z" fill="#7AC943" />
        <circle cx="15.5" cy="27.5" r="4" fill="#FFFFFF" />
      </svg>
    );
  }

  if (pkg.includes('techcom') || label.includes('tcb') || label.includes('techcom')) {
    return (
      <svg viewBox="0 0 44 44" className={className} fill="none">
        <rect x="2" y="2" width="40" height="40" rx="12" fill="#D71920" />
        <rect x="11" y="13" width="22" height="5" rx="1.5" fill="#FFFFFF" />
        <rect x="19" y="18" width="6" height="14" rx="1.5" fill="#FFFFFF" />
      </svg>
    );
  }

  if (pkg.includes('mbmobile') || label.includes('mb')) {
    return (
      <svg viewBox="0 0 44 44" className={className} fill="none">
        <rect x="2" y="2" width="40" height="40" rx="12" fill="#141ED2" />
        <path d="M22 10L24.8 18.5L33.5 18.5L26.5 23.6L29.2 32L22 26.8L14.8 32L17.5 23.6L10.5 18.5L19.2 18.5L22 10Z" fill="#EF4444" stroke="#FFFFFF" strokeWidth="1.2" />
      </svg>
    );
  }

  if (pkg.includes('bidv') || label.includes('bidv')) {
    return (
      <svg viewBox="0 0 44 44" className={className} fill="none">
        <rect x="2" y="2" width="40" height="40" rx="12" fill="#005B52" />
        <circle cx="22" cy="22" r="10.5" fill="#FDB813" />
        <text x="22" y="25" textAnchor="middle" fill="#005B52" fontSize="8.5" fontWeight="900" fontFamily="system-ui, sans-serif">
          BIDV
        </text>
      </svg>
    );
  }

  if (pkg.includes('vietin') || label.includes('vietin') || label.includes('ipay')) {
    return (
      <svg viewBox="0 0 44 44" className={className} fill="none">
        <rect x="2" y="2" width="40" height="40" rx="12" fill="#0054A6" />
        <circle cx="22" cy="22" r="10.5" fill="#FFFFFF" />
        <path d="M12 22C12 16.5 16.5 12 22 12V22H12Z" fill="#DA2128" />
        <circle cx="22" cy="22" r="4" fill="#0054A6" />
      </svg>
    );
  }

  if (pkg.includes('acb') || label.includes('acb')) {
    return (
      <svg viewBox="0 0 44 44" className={className} fill="none">
        <rect x="2" y="2" width="40" height="40" rx="12" fill="#004C97" />
        <text x="22" y="26" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="900" fontFamily="system-ui, sans-serif">
          ACB
        </text>
      </svg>
    );
  }

  if (category === 'bank') {
    return (
      <svg viewBox="0 0 44 44" className={className} fill="none">
        <rect x="2" y="2" width="40" height="40" rx="12" fill="#059669" />
        <path d="M22 10L34 17H10L22 10Z" fill="#FEF08A" />
        <rect x="12" y="19" width="4" height="11" rx="1" fill="#FFFFFF" />
        <rect x="20" y="19" width="4" height="11" rx="1" fill="#FFFFFF" />
        <rect x="28" y="19" width="4" height="11" rx="1" fill="#FFFFFF" />
        <rect x="10" y="31" width="24" height="3.5" rx="1.5" fill="#FEF08A" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 44 44" className={className} fill="none">
      <defs>
        <linearGradient id="noth" x1="4" y1="4" x2="40" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#64748B" />
          <stop offset="100%" stopColor="#334155" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="40" height="40" rx="12" fill="url(#noth)" />
      <path d="M22 11C17.5 11 14 14.6 14 19V25L11.5 29H32.5L30 25V19C30 14.6 26.5 11 22 11Z" fill="#FFFFFF" />
      <circle cx="22" cy="32.5" r="2.5" fill="#FDE047" />
    </svg>
  );
};

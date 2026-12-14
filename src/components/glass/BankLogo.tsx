import React, { useEffect, useState } from 'react';
import {
  findBankByCode,
  refreshOfficialVietQrBanks,
  subscribeVietnamBanks,
  type VietnamBank,
} from '../../data/vietnamBanks';

interface BankLogoProps {
  bankCode: string;
  bankShortName?: string;
  logoUrl?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export const BankLogo: React.FC<BankLogoProps> = ({
  bankCode,
  bankShortName,
  logoUrl,
  size = 'md',
  className = '',
}) => {
  const [, setBankListVersion] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    void refreshOfficialVietQrBanks();
    return subscribeVietnamBanks(() => {
      setBankListVersion((v) => v + 1);
    });
  }, []);

  const bank: VietnamBank | undefined = findBankByCode(bankCode);
  const resolvedLogo = logoUrl || bank?.logo || '';
  const resolvedShort = bank?.shortName || bankShortName || bankCode || 'BANK';

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedLogo, bankCode]);

  const dim =
    size === 'sm'
      ? 'w-8 h-8 rounded-lg'
      : size === 'lg'
        ? 'w-14 h-11 rounded-xl'
        : 'w-12 h-9 rounded-xl';

  return (
    <div
      className={`relative shrink-0 overflow-hidden bg-white border border-slate-200/90 shadow-sm flex items-center justify-center p-1 ${dim} ${className}`}
      title={`${bank?.fullName || resolvedShort} (${bank?.code || bankCode})`}
    >
      {resolvedLogo && !imgFailed ? (
        <img
          src={resolvedLogo}
          alt={resolvedShort}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain"
        />
      ) : (
        <span className="font-mono-num font-extrabold text-[10px] tracking-tight text-slate-800 uppercase text-center leading-none px-0.5 truncate">
          {bank?.code || bankCode || resolvedShort.slice(0, 5)}
        </span>
      )}
    </div>
  );
};

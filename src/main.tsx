import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Lỗi hiển thị giao diện.',
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('[ViLuong] React ErrorBoundary caught render error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh flex items-center justify-center p-6">
          <div className="liquid-glass-card rounded-3xl p-6 max-w-md text-center space-y-3">
            <div className="font-display font-bold text-lg text-slate-900">
              Vĩ Lương Business
            </div>
            <div className="text-xs text-rose-700">
              Ứng dụng gặp lỗi khởi tạo tạm thời: {this.state.message}
            </div>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="liquid-glass-active min-h-[42px] px-4 py-2 rounded-2xl text-xs font-bold cursor-pointer"
            >
              <span className="relative z-10">Khởi động lại ứng dụng</span>
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>
);

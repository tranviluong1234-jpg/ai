import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import { formatVND } from '../money/viMoneyReader';
import type {
  AppSettings,
  Customer,
  Expense,
  InvoiceTemplateId,
  Order,
  Payment,
  Product,
} from '../../types/domain';

export type InvoicePaperSize = 'A4' | 'A5' | 'K80';
export type { InvoiceTemplateId };

export interface InvoiceTemplateOption {
  id: InvoiceTemplateId;
  label: string;
  defaultPaper: InvoicePaperSize;
  description: string;
}

export const INVOICE_TEMPLATE_OPTIONS: InvoiceTemplateOption[] = [
  { id: 'classic', label: 'Cổ điển', defaultPaper: 'A4', description: 'Bảng khung truyền thống chuẩn cửa hàng' },
  { id: 'modern', label: 'Hiện đại', defaultPaper: 'A4', description: 'Điểm nhấn tiêu đề xanh nổi bật, gọn đẹp' },
  { id: 'minimal', label: 'Tối giản', defaultPaper: 'A4', description: 'Tiết kiệm mực, đường kẻ thanh mảnh' },
  { id: 'professional', label: 'Chuyên nghiệp', defaultPaper: 'A4', description: 'Nổi bật logo Vĩ Lương & khung thông tin 2 cột' },
  { id: 'k80', label: 'K80 (80mm)', defaultPaper: 'K80', description: 'Khổ giấy in nhiệt 80mm' },
  { id: 'a5', label: 'Khổ A5', defaultPaper: 'A5', description: 'Bố cục gọn vừa vặn 1 trang A5' },
];

export interface VisibleInvoiceSummary {
  hasPhone: boolean;
  hasAddress: boolean;
  hasDeliveryDate: boolean;
  hasWarranty: boolean;
  hasShippingFee: boolean;
  hasOtherCosts: boolean;
  hasDeposit: boolean;
  hasPaid: boolean;
  hasDebt: boolean;
  hasNotes: boolean;
  hasBankAccount: boolean;
}

export function getVisibleInvoiceFields(order: Order): VisibleInvoiceSummary {
  return {
    hasPhone: Boolean(order.customerPhone && order.customerPhone.trim()),
    hasAddress: Boolean(order.customerAddress && order.customerAddress.trim()),
    hasDeliveryDate: Boolean(order.deliveryDate && order.deliveryDate.trim()),
    hasWarranty: Boolean(order.warrantyMonths && order.warrantyMonths > 0),
    hasShippingFee: Boolean(order.shippingFee && order.shippingFee > 0),
    hasOtherCosts: Boolean(order.otherCosts && order.otherCosts > 0),
    hasDeposit: Boolean(order.depositAmount && order.depositAmount > 0),
    hasPaid: Boolean(order.paidAmount && order.paidAmount > 0),
    hasDebt: Boolean(order.debtAmount && order.debtAmount > 0),
    hasNotes: Boolean(order.notes && order.notes.trim()),
    hasBankAccount: Boolean(order.bankAccount?.accountNumber && order.bankAccount.accountNumber.trim()),
  };
}

export function sanitizeBrandSpelling(text: string): string {
  return (text || '')
    .replace(/VĨ LƯỢNG/g, 'VĨ LƯƠNG')
    .replace(/Vĩ Lượng/g, 'Vĩ Lương');
}

export function resolveInvoiceLogo(settings: Pick<AppSettings, 'companyLogoDataUrl'>, defaultLogoUrl: string): string | null {
  if (settings.companyLogoDataUrl === '__NONE__') return null;
  if (settings.companyLogoDataUrl && settings.companyLogoDataUrl.trim()) {
    return settings.companyLogoDataUrl;
  }
  return defaultLogoUrl;
}

export async function exportElementToJPG(el: HTMLElement, filename: string): Promise<void> {
  const canvas = await html2canvas(el, {
    scale: 2,
    backgroundColor: '#ffffff',
    useCORS: true,
  });
  const dataUrl = canvas.toDataURL('image/jpeg', 0.94);
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename.endsWith('.jpg') ? filename : `${filename}.jpg`;
  link.click();
}

export async function exportElementToPDF(
  el: HTMLElement,
  filename: string,
  paperSize: InvoicePaperSize = 'A4'
): Promise<void> {
  const canvas = await html2canvas(el, {
    scale: 2,
    backgroundColor: '#ffffff',
    useCORS: true,
  });
  const imgData = canvas.toDataURL('image/jpeg', 0.95);

  const formatMap: Record<InvoicePaperSize, [number, number]> = {
    A4: [210, 297],
    A5: [148, 210],
    K80: [80, Math.max(120, Math.round((canvas.height / canvas.width) * 80) + 10)],
  };

  const [w, h] = formatMap[paperSize];
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [w, h],
  });

  const margin = paperSize === 'K80' ? 3 : 8;
  const imgW = w - margin * 2;
  const imgH = (canvas.height / canvas.width) * imgW;
  pdf.addImage(imgData, 'JPEG', margin, margin, imgW, Math.min(imgH, h - margin * 2));
  pdf.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export async function shareInvoiceToZalo(order: Order, el?: HTMLElement | null): Promise<{ shared: boolean; message: string }> {
  const vis = getVisibleInvoiceFields(order);
  const textSummary = [
    `HÓA ĐƠN ${order.isQuote ? 'BÁO GIÁ' : 'BÁN HÀNG'} - ${order.orderCode}`,
    `Khách hàng: ${order.customerName}${vis.hasPhone ? ` (${order.customerPhone})` : ''}`,
    vis.hasAddress ? `Địa chỉ: ${order.customerAddress}` : '',
    `Sản phẩm: ${order.items.map((i) => `${i.name} x${i.quantity}`).join(', ')}`,
    order.totalAmount > 0 ? `Tổng tiền hàng: ${formatVND(order.totalAmount)}` : '',
    vis.hasShippingFee ? `Phí vận chuyển: ${formatVND(order.shippingFee)}` : '',
    vis.hasDeposit ? `Tiền cọc: ${formatVND(order.depositAmount)}` : '',
    vis.hasPaid ? `Đã thanh toán: ${formatVND(order.paidAmount)}` : '',
    vis.hasDebt ? `Còn nợ: ${formatVND(order.debtAmount)}` : '',
    vis.hasNotes ? `Ghi chú: ${order.notes}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  if (el && typeof navigator !== 'undefined' && navigator.share) {
    try {
      const canvas = await html2canvas(el, { scale: 2, backgroundColor: '#ffffff', useCORS: true });
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
      if (blob) {
        const file = new File([blob], `${order.orderCode}.jpg`, { type: 'image/jpeg' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `Hóa đơn ${order.orderCode}`,
            text: textSummary,
            files: [file],
          });
          return { shared: true, message: 'Đã mở chia sẻ hóa đơn (chọn Zalo để gửi).' };
        }
      }
      await navigator.share({ title: `Hóa đơn ${order.orderCode}`, text: textSummary });
      return { shared: true, message: 'Đã chia sẻ nội dung hóa đơn.' };
    } catch {
      // fall through to clipboard + Zalo link
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    await navigator.clipboard.writeText(textSummary).catch(() => undefined);
  }
  const phoneDigits = order.customerPhone.replace(/\D/g, '');
  if (phoneDigits.length >= 9) {
    const normalized = phoneDigits.startsWith('84') ? '0' + phoneDigits.slice(2) : phoneDigits;
    window.open(`https://zalo.me/${normalized}`, '_blank', 'noopener,noreferrer');
    return { shared: true, message: 'Đã sao chép thông tin hóa đơn và mở Zalo của khách hàng.' };
  }
  return { shared: true, message: 'Đã sao chép nội dung hóa đơn vào bộ nhớ tạm để dán gửi qua Zalo.' };
}

export function formatEscPosReceiptText(order: Order, companyName: string, companyPhone: string): string {
  const vis = getVisibleInvoiceFields(order);
  const line = '--------------------------------';
  const lines = [
    sanitizeBrandSpelling(companyName).toUpperCase(),
    companyPhone ? `DT: ${companyPhone}` : '',
    line,
    `${order.isQuote ? 'BAO GIA' : 'HOA DON'}: ${order.orderCode}`,
    `Ngay: ${order.orderDate}`,
    `Khach: ${order.customerName}`,
    vis.hasPhone ? `SDT: ${order.customerPhone}` : '',
    vis.hasAddress ? `DC: ${order.customerAddress}` : '',
    vis.hasDeliveryDate ? `Ngay giao: ${order.deliveryDate}` : '',
    vis.hasWarranty ? `Bao hanh: ${order.warrantyMonths} thang` : '',
    line,
    ...order.items.map(
      (it) => `${it.name} x${it.quantity} = ${formatVND(it.unitPrice * it.quantity)}`
    ),
    line,
    order.totalAmount > 0 ? `Tong hang: ${formatVND(order.totalAmount)}` : '',
    vis.hasShippingFee ? `Phi van chuyen: ${formatVND(order.shippingFee)}` : '',
    vis.hasOtherCosts ? `Chi phi khac: ${formatVND(order.otherCosts)}` : '',
    vis.hasDeposit ? `Tien coc: ${formatVND(order.depositAmount)}` : '',
    vis.hasPaid ? `Da thanh toan: ${formatVND(order.paidAmount)}` : '',
    vis.hasDebt ? `Con no: ${formatVND(order.debtAmount)}` : '',
    vis.hasNotes ? `Ghi chu: ${order.notes}` : '',
    line,
    'Cam on quy khach!',
  ].filter(Boolean);
  return lines.join('\n');
}

export function exportBusinessReportExcel(params: {
  orders: Order[];
  customers: Customer[];
  products: Product[];
  payments: Payment[];
  expenses: Expense[];
}): void {
  const wb = XLSX.utils.book_new();

  const orderRows = params.orders.map((o) => ({
    'Mã đơn': o.orderCode,
    'Loại': o.isQuote ? 'Báo giá' : 'Đơn hàng',
    'Ngày': o.orderDate,
    'Khách hàng': o.customerName,
    'SĐT': o.customerPhone,
    'Tổng bán (VND)': o.totalAmount,
    'Giá vốn (VND)': o.costTotal,
    'Phí VC & Khác (VND)': o.shippingFee + o.otherCosts,
    'Lợi nhuận (VND)': o.profit,
    'Đã thu (VND)': o.paidAmount,
    'Còn nợ (VND)': o.debtAmount,
    'Trạng thái': o.status,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(orderRows), 'DonHang');

  const custRows = params.customers.map((c) => ({
    'Tên khách': c.name,
    'SĐT': c.phone,
    'Địa chỉ': c.address,
    'Đã thanh toán (VND)': c.totalSpent,
    'Công nợ (VND)': c.totalDebt,
    'Ghi chú': c.notes,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(custRows), 'KhachHang');

  const prodRows = params.products.map((p) => ({
    'Mã máy': p.machineCode,
    'Tên máy': p.name,
    'Hãng': p.brand,
    'Model': p.model,
    'Năm SX': p.manufactureYear,
    'Giá vốn (VND)': p.costPrice,
    'Giá bán (VND)': p.sellPrice,
    'Trạng thái': p.status,
    'Ngày nhập': p.importDate,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(prodRows), 'KhoMay');

  const payRows = params.payments.map((p) => ({
    'Mã đơn': p.orderCode,
    'Khách hàng': p.customerName,
    'Số tiền (VND)': p.amount,
    'Loại': p.kind,
    'Hình thức': p.method === 'cash' ? 'Tiền mặt' : 'Chuyển khoản',
    'Ngân hàng': p.bankAccount?.bankName || '',
    'Ngày thu': p.paidAt.slice(0, 10),
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(payRows), 'ThuTien');

  const expRows = params.expenses.map((e) => ({
    'Khoản chi': e.title,
    'Nhóm': e.category,
    'Số tiền (VND)': e.amount,
    'Hình thức': e.method === 'cash' ? 'Tiền mặt' : 'Chuyển khoản',
    'Ngày chi': e.expenseDate,
  }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(expRows), 'ChiPhi');

  const fileName = `ViLuong_BaoCao_${new Date().toISOString().slice(0, 10)}.xlsx`;
  XLSX.writeFile(wb, fileName);
}

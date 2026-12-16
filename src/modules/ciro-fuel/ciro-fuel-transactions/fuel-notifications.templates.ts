import type { PushLocale } from '../../notifications/device-token.schema';

/**
 * 027 (contracts/push-notifications.md §1): en/ar text for fuel pushes,
 * rendered per device token locale. Text never includes the owner's balance.
 */
export type Rendered = { title: string; body: string };

/** `89.82` from integer halalas, no floating point. */
function sar(halalas: number): string {
  const abs = Math.abs(Math.trunc(halalas));
  const whole = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${whole}.${(abs % 100).toString().padStart(2, '0')}`;
}

/** `41.2` from millilitres. */
function liters(ml: number): string {
  return (Math.round(ml / 100) / 10).toString();
}

const REJECTION_TEXT: Record<string, { en: string; ar: string }> = {
  'car-fuel-type-mismatch': {
    en: 'Fuel type does not match the car',
    ar: 'نوع الوقود لا يطابق السيارة',
  },
  'station-fuel-type-unsupported': {
    en: 'The station does not sell this fuel',
    ar: 'المحطة لا تبيع هذا الوقود',
  },
  'fuel-volume-exceeds-tank-capacity': {
    en: 'More fuel than the tank holds',
    ar: 'كمية الوقود أكبر من سعة الخزان',
  },
  'unit-price-mismatch': {
    en: 'Price per liter does not match',
    ar: 'سعر اللتر لا يطابق',
  },
  'total-amount-mismatch': {
    en: 'Total does not match liters × price',
    ar: 'الإجمالي لا يطابق اللترات × السعر',
  },
};

export function rejectionText(reason: string, locale: PushLocale): string {
  const entry = REJECTION_TEXT[reason];
  if (entry) return entry[locale];
  return locale === 'en' ? 'Needs review' : 'يحتاج إلى مراجعة';
}

export interface PaymentCompletedVars {
  driverName: string;
  carName: string;
  litersMl: number;
  amountHalalas: number;
}

export function paymentCompleted(
  v: PaymentCompletedVars,
  locale: PushLocale,
): Rendered {
  const l = liters(v.litersMl);
  const a = sar(v.amountHalalas);
  return locale === 'en'
    ? {
        title: 'Fuel paid',
        body: `${v.driverName} fueled ${v.carName} · ${l} L · SAR ${a}`,
      }
    : {
        title: 'تم دفع الوقود',
        body: `${v.driverName} زوّد ${v.carName} · ${l} لتر · ${a} ر.س`,
      };
}

export interface PaymentFailedVars {
  driverName: string;
  carName: string;
  insufficientBalance: boolean;
}

export function paymentFailed(
  v: PaymentFailedVars,
  locale: PushLocale,
): Rendered {
  if (v.insufficientBalance) {
    return locale === 'en'
      ? {
          title: 'Top up your Ciro wallet',
          body: `A fueling of ${v.carName} couldn't be paid`,
        }
      : {
          title: 'اشحن محفظة سيرو',
          body: `تعذّر دفع تزويد ${v.carName} بالوقود`,
        };
  }
  return locale === 'en'
    ? {
        title: 'Fuel payment failed',
        body: `${v.driverName} · ${v.carName}: the payment didn't go through`,
      }
    : {
        title: 'فشل دفع الوقود',
        body: `${v.driverName} · ${v.carName}: لم تتم عملية الدفع`,
      };
}

export interface SessionRejectedVars {
  driverName: string;
  carName: string;
  firstReason: string;
}

export function sessionRejected(
  v: SessionRejectedVars,
  locale: PushLocale,
): Rendered {
  const reason = rejectionText(v.firstReason, locale);
  return locale === 'en'
    ? {
        title: 'Fueling rejected',
        body: `${v.driverName} · ${v.carName}: ${reason}`,
      }
    : {
        title: 'تم رفض التزويد',
        body: `${v.driverName} · ${v.carName}: ${reason}`,
      };
}

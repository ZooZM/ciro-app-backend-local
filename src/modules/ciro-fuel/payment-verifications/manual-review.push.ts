import type { PushMessage } from '../../notifications/push.service';
import { toIdString } from '../mapper.utils';
import {
  CIRO_FUEL_MANUAL_REVIEW_TTL_MS,
  PUSH_MANUAL_REVIEW_DECIDED,
  PUSH_MANUAL_REVIEW_REQUESTED,
} from './consts/payment-verification.constants';
import type { PaymentVerification } from './schemas/payment-verification.schema';

/** To the car owner: a driver submitted photos for manual verification. */
export function manualReviewRequestedPush(
  verification: PaymentVerification,
): PushMessage {
  const minutes = Math.round(CIRO_FUEL_MANUAL_REVIEW_TTL_MS / 60000);
  return {
    type: PUSH_MANUAL_REVIEW_REQUESTED,
    data: {
      verificationId: toIdString(verification._id),
      carId: toIdString(verification.car),
      expiresAt: verification.manualReview?.expiresAt?.toISOString(),
    },
    render: (locale) =>
      locale === 'en'
        ? {
            title: 'Fuel payment needs your review',
            body: `A driver is waiting for you to check the fueling photos. You have ${minutes} minutes.`,
          }
        : {
            title: 'دفعة وقود تحتاج مراجعتك',
            body: `سائق ينتظر مراجعتك لصور التعبئة. لديك ${minutes} دقائق.`,
          },
  };
}

/** To the driver: the car owner approved or rejected the manual verification. */
export function manualReviewDecidedPush(
  verification: PaymentVerification,
  approved: boolean,
): PushMessage {
  return {
    type: PUSH_MANUAL_REVIEW_DECIDED,
    data: {
      verificationId: toIdString(verification._id),
      carId: toIdString(verification.car),
      decision: approved ? 'approved' : 'rejected',
    },
    render: (locale) => {
      if (locale === 'en') {
        return approved
          ? {
              title: 'Fuel payment approved',
              body: 'The car owner approved your fuel payment.',
            }
          : {
              title: 'Fuel payment rejected',
              body: 'The car owner rejected your fuel payment.',
            };
      }
      return approved
        ? {
            title: 'تمت الموافقة على دفعة الوقود',
            body: 'وافق مالك السيارة على دفعة الوقود.',
          }
        : {
            title: 'تم رفض دفعة الوقود',
            body: 'رفض مالك السيارة دفعة الوقود.',
          };
    },
  };
}

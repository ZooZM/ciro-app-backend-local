import { TestingModuleBuilder } from '@nestjs/testing';
import { AdminKeyGuard } from '../../../common/guards/admin-key.guard';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { SelfGuard } from './self.guard';
import {
  CarMemberGuard,
  CarOwnerByCarIdGuard,
  CarOwnerGuard,
  InvitationDriverGuard,
  InvitationOwnerGuard,
  InvitationPartyGuard,
  OwnerDriversRecordGuard,
  OwnershipRecordGuard,
  TransactionPartyGuard,
} from './resource-guards';

/** Controller unit specs test the handlers; guards have their own specs. */
export function allowAllGuards(builder: TestingModuleBuilder) {
  const allow = { canActivate: () => true };
  for (const guard of [
    AdminKeyGuard,
    JwtAuthGuard,
    SelfGuard,
    CarMemberGuard,
    CarOwnerByCarIdGuard,
    CarOwnerGuard,
    InvitationDriverGuard,
    InvitationOwnerGuard,
    InvitationPartyGuard,
    OwnerDriversRecordGuard,
    OwnershipRecordGuard,
    TransactionPartyGuard,
  ]) {
    builder = builder.overrideGuard(guard).useValue(allow);
  }
  return builder;
}

import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { AdminKeyGuard } from '../../../common/guards/admin-key.guard';
import { Self, SelfGuard } from '../guards/self.guard';
import {
  InvitationDriverGuard,
  InvitationOwnerGuard,
  InvitationPartyGuard,
} from '../guards/resource-guards';
import { DriverInvitationsService } from './driver-invitations.service';
import { CreateDriverInvitationDto } from './dto/create-driver-invitation.dto';
import { DriverInvitationMapper } from './mapper/driver-invitation.mapper';

@Controller('driver-invitations')
export class DriverInvitationsController {
  constructor(
    private readonly driverInvitationsService: DriverInvitationsService,
  ) {}

  @UseGuards(JwtAuthGuard, SelfGuard)
  @Self('body', 'owner')
  @Post()
  async create(@Body() createDriverInvitationDto: CreateDriverInvitationDto) {
    const invitation = await this.driverInvitationsService.create(
      createDriverInvitationDto,
    );
    return DriverInvitationMapper.toResponseDto(invitation);
  }

  @UseGuards(AdminKeyGuard)
  @Get()
  async findAll() {
    const invitations = await this.driverInvitationsService.findAll();
    return invitations.map((invitation) =>
      DriverInvitationMapper.toResponseDto(invitation),
    );
  }

  @UseGuards(JwtAuthGuard, InvitationPartyGuard)
  @Get(':id')
  async findOne(@Param('id') id: string) {
    const invitation = await this.driverInvitationsService.findOne(id);
    return DriverInvitationMapper.toResponseDto(invitation);
  }

  @UseGuards(JwtAuthGuard, InvitationDriverGuard)
  @Put(':id/accept')
  acceptInvitation(@Param('id') id: string) {
    return this.driverInvitationsService.acceptInvitation(id);
  }

  @UseGuards(JwtAuthGuard, InvitationDriverGuard)
  @Put(':id/reject')
  rejectInvitation(@Param('id') id: string) {
    return this.driverInvitationsService.rejectInvitation(id);
  }

  @UseGuards(JwtAuthGuard, InvitationOwnerGuard)
  @Delete(':id')
  async remove(@Param('id') id: string) {
    const invitation = await this.driverInvitationsService.remove(id);
    return invitation ? DriverInvitationMapper.toResponseDto(invitation) : null;
  }
}

import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
} from '@nestjs/common';
import { DriverInvitationsService } from './driver-invitations.service';
import { CreateDriverInvitationDto } from './dto/create-driver-invitation.dto';
import { DriverInvitationMapper } from './mapper/driver-invitation.mapper';

@Controller('driver-invitations')
export class DriverInvitationsController {
  constructor(
    private readonly driverInvitationsService: DriverInvitationsService,
  ) {}

  @Post()
  async create(@Body() createDriverInvitationDto: CreateDriverInvitationDto) {
    const invitation = await this.driverInvitationsService.create(
      createDriverInvitationDto,
    );
    return DriverInvitationMapper.toResponseDto(invitation);
  }

  @Get()
  async findAll() {
    const invitations = await this.driverInvitationsService.findAll();
    return invitations.map((invitation) =>
      DriverInvitationMapper.toResponseDto(invitation),
    );
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    const invitation = await this.driverInvitationsService.findOne(id);
    return DriverInvitationMapper.toResponseDto(invitation);
  }

  @Put(':id/accept')
  acceptInvitation(@Param('id') id: string) {
    return this.driverInvitationsService.acceptInvitation(id);
  }

  @Put(':id/reject')
  rejectInvitation(@Param('id') id: string) {
    return this.driverInvitationsService.rejectInvitation(id);
  }

  @Delete(':id')
  async remove(@Param('id') id: string) {
    const invitation = await this.driverInvitationsService.remove(id);
    return invitation ? DriverInvitationMapper.toResponseDto(invitation) : null;
  }
}

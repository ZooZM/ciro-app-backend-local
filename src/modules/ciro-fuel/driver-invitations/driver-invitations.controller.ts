import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { AdminKeyGuard } from '../../../common/guards/admin-key.guard';
import { ParseObjectIdPipe } from '../pipes/parse-object-id.pipe';
import { DriverInvitationsService } from './driver-invitations.service';
import { CreateDriverInvitationDto } from './dto/create-driver-invitation.dto';
import { DriverInvitationMapper } from './mapper/driver-invitation.mapper';

interface AuthedRequest {
  user: { userId: string };
}

@UseGuards(JwtAuthGuard)
@Controller('driver-invitations')
export class DriverInvitationsController {
  constructor(
    private readonly driverInvitationsService: DriverInvitationsService,
  ) {}

  // ----------------admin----------------

  @UseGuards(AdminKeyGuard)
  @Get('admin')
  async findAll() {
    const invitations = await this.driverInvitationsService.findAll();
    return invitations.map((invitation) =>
      DriverInvitationMapper.toResponseDto(invitation),
    );
  }

  @UseGuards(AdminKeyGuard)
  @Delete('admin/:id')
  async adminRemove(@Param('id', ParseObjectIdPipe) id: string) {
    const invitation = await this.driverInvitationsService.remove(id);
    return DriverInvitationMapper.toResponseDto(invitation);
  }

  // ----------------user----------------

  @Post()
  async create(
    @Req() req: AuthedRequest,
    @Body() createDriverInvitationDto: CreateDriverInvitationDto,
  ) {
    const invitation = await this.driverInvitationsService.create(
      req.user.userId,
      createDriverInvitationDto,
    );
    return DriverInvitationMapper.toResponseDto(invitation);
  }

  @Get('me/sent')
  async findSent(@Req() req: AuthedRequest) {
    const invitations = await this.driverInvitationsService.findAllByOwnerId(
      req.user.userId,
    );
    return invitations.map((invitation) =>
      DriverInvitationMapper.toResponseDto(invitation),
    );
  }

  @Get('me/received')
  async findReceived(@Req() req: AuthedRequest) {
    const invitations = await this.driverInvitationsService.findAllByDriverId(
      req.user.userId,
    );
    return invitations.map((invitation) =>
      DriverInvitationMapper.toResponseDto(invitation),
    );
  }

  @Get(':id')
  async findOne(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    const invitation = await this.driverInvitationsService.findOneFor(
      id,
      req.user.userId,
    );
    return DriverInvitationMapper.toResponseDto(invitation);
  }

  @Put(':id/accept')
  acceptInvitation(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    return this.driverInvitationsService.acceptInvitation(id, req.user.userId);
  }

  @Put(':id/reject')
  rejectInvitation(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    return this.driverInvitationsService.rejectInvitation(id, req.user.userId);
  }

  @Delete(':id')
  async cancel(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    const invitation = await this.driverInvitationsService.cancelInvitation(
      id,
      req.user.userId,
    );
    return DriverInvitationMapper.toResponseDto(invitation);
  }
}

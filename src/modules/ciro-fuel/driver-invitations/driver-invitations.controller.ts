import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { AdminKeyGuard } from '../../../common/guards/admin-key.guard';
import { ParseObjectIdPipe } from '../pipes/parse-object-id.pipe';
import { DriverInvitationsService } from './driver-invitations.service';
import { CreateDriverInvitationDto } from './dto/create-driver-invitation.dto';
import { CreateDriverInvitationBatchDto } from './dto/create-driver-invitation-batch.dto';
import { DriverInvitationMapper } from './mapper/driver-invitation.mapper';
import type { AuthedRequest } from '../common/authed-request';
import { mapPage } from '../common/pagination';
import { ListDriverInvitationsQuery } from './dto/list-driver-invitations.query';

@UseGuards(JwtAuthGuard)
@Controller('driver-invitations')
export class DriverInvitationsController {
  constructor(
    private readonly driverInvitationsService: DriverInvitationsService,
  ) {}

  // ----------------admin----------------

  @UseGuards(AdminKeyGuard)
  @Get('admin')
  async findAll(@Query() query: ListDriverInvitationsQuery) {
    const page = await this.driverInvitationsService.findPage(query);
    return mapPage(page, (invitation) =>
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

  /** Invites several drivers; `maxAccepted` caps how many can accept. */
  @Post('batch')
  async createBatch(
    @Req() req: AuthedRequest,
    @Body() createBatchDto: CreateDriverInvitationBatchDto,
  ) {
    const { batch, invitations } =
      await this.driverInvitationsService.createBatch(
        req.user.userId,
        createBatchDto,
      );
    return DriverInvitationMapper.toBatchResponseDto(batch, invitations);
  }

  @Get('me/sent')
  async findSent(
    @Req() req: AuthedRequest,
    @Query() query: ListDriverInvitationsQuery,
  ) {
    const page = await this.driverInvitationsService.findSentPage(
      req.user.userId,
      query,
    );
    return mapPage(page, (invitation) =>
      DriverInvitationMapper.toResponseDto(invitation),
    );
  }

  @Get('me/received')
  async findReceived(
    @Req() req: AuthedRequest,
    @Query() query: ListDriverInvitationsQuery,
  ) {
    const page = await this.driverInvitationsService.findReceivedPage(
      req.user.userId,
      query,
    );
    return mapPage(page, (invitation) =>
      DriverInvitationMapper.toResponseDto(invitation),
    );
  }

  // B-06: every invitation, populated. Declared before `:id`.
  @Get('received')
  async received(@Req() req: AuthedRequest) {
    const list = await this.driverInvitationsService.findReceived(
      req.user.userId,
    );
    return list.map((i) => DriverInvitationMapper.toPopulatedResponseDto(i));
  }

  @Get('sent')
  async sent(@Req() req: AuthedRequest) {
    const list = await this.driverInvitationsService.findSent(req.user.userId);
    return list.map((i) => DriverInvitationMapper.toPopulatedResponseDto(i));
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
  async acceptInvitation(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    const invitation = await this.driverInvitationsService.acceptInvitation(
      id,
      req.user.userId,
    );
    return DriverInvitationMapper.toResponseDto(invitation);
  }

  @Put(':id/reject')
  async rejectInvitation(
    @Req() req: AuthedRequest,
    @Param('id', ParseObjectIdPipe) id: string,
  ) {
    const invitation = await this.driverInvitationsService.rejectInvitation(
      id,
      req.user.userId,
    );
    return DriverInvitationMapper.toResponseDto(invitation);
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

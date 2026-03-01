import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateMasterDto } from './dto/create-master.dto';
import { UpdateMasterDto } from './dto/update-master.dto';
import * as bcrypt from 'bcryptjs';
import { Prisma } from '@prisma/client';

const BCRYPT_ROUNDS = 12;

export const MASTER_STATUSES = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
} as const;

export const ALLOWED_MASTER_STATUSES = Object.values(MASTER_STATUSES);

// Status codes for orders (used for cash submission handover logic)
const CLOSED_ORDER_STATUS_CODE = 'closed';
const CASH_SUBMISSION_PENDING_STATUSES = ['pending', 'under_review'];

const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

@Injectable()
export class MastersService {
  private readonly logger = new Logger(MastersService.name);

  constructor(private prisma: PrismaService) {}

  private async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, BCRYPT_ROUNDS);
  }

  private validateStatus(status: string): void {
    if (!ALLOWED_MASTER_STATUSES.includes(status as any)) {
      throw new BadRequestException(
        `Недопустимое значение статуса. Допустимые: ${ALLOWED_MASTER_STATUSES.join(', ')}`
      );
    }
  }

  private normalizePagination(page?: number, limit?: number): { skip: number; take: number; page: number; limit: number } {
    const normalizedPage = Math.max(1, page || DEFAULT_PAGE);
    const normalizedLimit = Math.min(MAX_LIMIT, Math.max(1, limit || DEFAULT_LIMIT));
    return {
      page: normalizedPage,
      limit: normalizedLimit,
      skip: (normalizedPage - 1) * normalizedLimit,
      take: normalizedLimit,
    };
  }

  async findAll(cityId?: number, status?: string, user?: any, page?: number, limit?: number) {
    if (status && status !== 'all') {
      this.validateStatus(status);
    }

    const where: Prisma.MasterWhereInput = {};

    if (user?.role === 'director' && user?.cityIds && user.cityIds.length > 0) {
      if (cityId && user.cityIds.includes(cityId)) {
        where.cityIds = { has: cityId };
      } else {
        where.cityIds = { hasSome: user.cityIds };
      }
    } else if (cityId) {
      where.cityIds = { has: cityId };
    }

    if (status && status !== 'all') {
      where.status = status;
    }

    const { skip, take, page: normalizedPage, limit: normalizedLimit } = this.normalizePagination(page, limit);

    const [masters, total] = await Promise.all([
      this.prisma.master.findMany({
        where,
        select: {
          id: true,
          name: true,
          login: true,
          cityIds: true,
          status: true,
          note: true,
          chatId: true,
          passport: true,
          contract: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: [
          { status: 'asc' },
          { createdAt: 'desc' },
        ],
        skip,
        take,
      }),
      this.prisma.master.count({ where }),
    ]);

    this.logger.log(`Retrieved ${masters.length} masters (page: ${normalizedPage}, cityId: ${cityId || 'all'}, status: ${status || 'all'})`);

    return {
      success: true,
      data: masters,
      pagination: {
        page: normalizedPage,
        limit: normalizedLimit,
        total,
        totalPages: Math.ceil(total / normalizedLimit),
        hasNext: normalizedPage * normalizedLimit < total,
        hasPrev: normalizedPage > 1,
      },
    };
  }

  async findOne(id: number) {
    if (!id || isNaN(id)) {
      throw new BadRequestException('Invalid master ID');
    }

    const master = await this.prisma.master.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        login: true,
        cityIds: true,
        status: true,
        note: true,
        chatId: true,
        passport: true,
        contract: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!master) {
      throw new NotFoundException(`Master with ID ${id} not found`);
    }

    return {
      success: true,
      data: master,
    };
  }

  async findByCityId(cityId: number) {
    const masters = await this.prisma.master.findMany({
      where: {
        cityIds: { has: cityId },
        status: MASTER_STATUSES.ACTIVE,
      },
      select: {
        id: true,
        name: true,
        cityIds: true,
        chatId: true,
      },
      orderBy: { name: 'asc' },
    });

    return {
      success: true,
      data: masters,
      total: masters.length,
    };
  }

  async create(createMasterDto: CreateMasterDto) {
    const { password, cityIds, login, ...masterData } = createMasterDto;

    if (login) {
      const existingMaster = await this.prisma.master.findUnique({
        where: { login },
        select: { id: true },
      });

      if (existingMaster) {
        throw new BadRequestException(`Логин "${login}" уже используется`);
      }
    }

    const hashedPassword = password ? await this.hashPassword(password) : undefined;

    const master = await this.prisma.master.create({
      data: {
        ...masterData,
        login,
        password: hashedPassword,
        cityIds: cityIds || [],
        status: createMasterDto.status || MASTER_STATUSES.ACTIVE,
        role: 'master',
      },
      select: {
        id: true,
        name: true,
        login: true,
        cityIds: true,
        status: true,
        note: true,
        chatId: true,
        passport: true,
        contract: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    this.logger.log({
      action: 'MASTER_CREATED',
      masterId: master.id,
      name: master.name,
      login: master.login,
      timestamp: new Date().toISOString(),
    });

    return {
      success: true,
      message: 'Master created successfully',
      data: master,
    };
  }

  async update(id: number, updateMasterDto: UpdateMasterDto, requestUser?: any) {
    const { password, cityIds, login, ...masterData } = updateMasterDto;

    const existingMaster = await this.prisma.master.findUnique({
      where: { id },
      select: { id: true, login: true, name: true },
    });

    if (!existingMaster) {
      throw new NotFoundException(`Master with ID ${id} not found`);
    }

    if (login && login !== existingMaster.login) {
      const loginExists = await this.prisma.master.findUnique({
        where: { login },
        select: { id: true },
      });

      if (loginExists) {
        throw new BadRequestException(`Логин "${login}" уже используется`);
      }
    }

    const updateData: Prisma.MasterUpdateInput = {
      ...masterData,
      updatedAt: new Date(),
    };

    if (password) {
      updateData.password = await this.hashPassword(password);

      this.logger.warn({
        action: 'PASSWORD_CHANGED',
        masterId: id,
        masterName: existingMaster.name,
        by: requestUser?.userId || 'unknown',
        timestamp: new Date().toISOString(),
      });
    }

    if (login !== undefined) {
      updateData.login = login;
    }

    if (cityIds !== undefined) {
      updateData.cityIds = cityIds;
    }

    const master = await this.prisma.master.update({
      where: { id },
      data: updateData,
      select: {
        id: true,
        name: true,
        login: true,
        cityIds: true,
        status: true,
        note: true,
        chatId: true,
        passport: true,
        contract: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    this.logger.log({
      action: 'MASTER_UPDATED',
      masterId: master.id,
      name: master.name,
      changedFields: Object.keys(updateMasterDto),
      by: requestUser?.userId || 'unknown',
      timestamp: new Date().toISOString(),
    });

    return {
      success: true,
      message: 'Master updated successfully',
      data: master,
    };
  }

  async updateStatus(id: number, status: string, requestUser?: any) {
    this.validateStatus(status);

    const existingMaster = await this.prisma.master.findUnique({
      where: { id },
      select: { id: true, name: true, status: true },
    });

    if (!existingMaster) {
      throw new NotFoundException(`Master with ID ${id} not found`);
    }

    const master = await this.prisma.master.update({
      where: { id },
      data: { status },
      select: {
        id: true,
        name: true,
        status: true,
      },
    });

    this.logger.log({
      action: 'STATUS_CHANGED',
      masterId: id,
      masterName: master.name,
      oldStatus: existingMaster.status,
      newStatus: status,
      by: requestUser?.userId || 'unknown',
      timestamp: new Date().toISOString(),
    });

    return {
      success: true,
      message: 'Master status updated',
      data: master,
    };
  }

  async remove(id: number) {
    const existingMaster = await this.prisma.master.findUnique({ where: { id } });
    if (!existingMaster) {
      throw new NotFoundException(`Master with ID ${id} not found`);
    }

    const ordersCount = await this.prisma.order.count({
      where: { masterId: id },
    });

    if (ordersCount > 0) {
      throw new BadRequestException(
        `Cannot delete master with ${ordersCount} orders. Change status to "${MASTER_STATUSES.INACTIVE}" instead.`,
      );
    }

    await this.prisma.master.delete({ where: { id } });

    this.logger.log(`Master deleted: ID ${id}`);

    return {
      success: true,
      message: 'Master deleted successfully',
    };
  }

  async getOrdersStats(masterId: number, startDate?: string, endDate?: string) {
    const master = await this.prisma.master.findUnique({
      where: { id: masterId },
      select: { id: true, name: true, cityIds: true },
    });

    if (!master) {
      throw new NotFoundException(`Master with ID ${masterId} not found`);
    }

    const stats = await this.prisma.$queryRaw<any[]>`
      SELECT 
        COUNT(*) as total_orders,
        COUNT(*) FILTER (WHERE os.code = ${CLOSED_ORDER_STATUS_CODE}) as completed_orders,
        COUNT(*) FILTER (WHERE os.code != ${CLOSED_ORDER_STATUS_CODE}) as in_progress_orders,
        COALESCE(SUM(o.result) FILTER (WHERE o.result IS NOT NULL), 0) as total_revenue,
        COALESCE(SUM(o.clean) FILTER (WHERE o.clean IS NOT NULL), 0) as clean_revenue,
        COALESCE(SUM(o.master_change) FILTER (WHERE o.master_change IS NOT NULL), 0) as master_change_revenue
      FROM orders_service.orders o
      JOIN orders_service.order_statuses os ON os.id = o.status_id
      WHERE o.master_id = ${masterId}
        ${startDate ? Prisma.sql`AND o.created_at >= ${new Date(startDate)}::timestamp` : Prisma.empty}
        ${endDate ? Prisma.sql`AND o.created_at <= ${new Date(endDate)}::timestamp` : Prisma.empty}
    `;

    const stat = stats[0];

    return {
      success: true,
      data: {
        master: {
          id: master.id,
          name: master.name,
          cityIds: master.cityIds,
        },
        orders: {
          total: parseInt(stat.total_orders),
          completed: parseInt(stat.completed_orders),
          inProgress: parseInt(stat.in_progress_orders),
        },
        revenue: {
          total: parseFloat(stat.total_revenue).toFixed(2),
          clean: parseFloat(stat.clean_revenue).toFixed(2),
          masterChange: parseFloat(stat.master_change_revenue).toFixed(2),
        },
      },
    };
  }

  async getHandoverSummary(user?: any) {
    const where: any = {
      status: { in: CASH_SUBMISSION_PENDING_STATUSES },
    };

    // Filter by director's city IDs
    if (user?.role === 'director' && user?.cityIds?.length > 0) {
      where.order = { cityId: { in: user.cityIds } };
    }

    const submissionsGrouped = await this.prisma.cashSubmission.groupBy({
      by: ['orderId'],
      where,
      _sum: {},
    });

    // Get order IDs from submissions
    const orderIds = submissionsGrouped.map((s) => s.orderId);

    const orders = await this.prisma.order.findMany({
      where: { id: { in: orderIds }, masterId: { not: null } },
      select: {
        id: true,
        masterId: true,
        clean: true,
        cashSubmission: {
          select: { status: true, amount: true },
        },
      },
    });

    // Group by masterId
    const masterMap = new Map<number, { ordersCount: number; totalAmount: number }>();
    for (const order of orders) {
      if (!order.masterId) continue;
      const existing = masterMap.get(order.masterId) ?? { ordersCount: 0, totalAmount: 0 };
      masterMap.set(order.masterId, {
        ordersCount: existing.ordersCount + 1,
        totalAmount: existing.totalAmount + (order.clean?.toNumber() ?? 0),
      });
    }

    const masterIds = [...masterMap.keys()];
    const masters = await this.prisma.master.findMany({
      where: { id: { in: masterIds } },
      select: { id: true, name: true, cityIds: true },
    });

    const mastersData = masters.map((m) => {
      const stats = masterMap.get(m.id)!;
      return {
        id: m.id,
        name: m.name,
        cityIds: m.cityIds,
        totalAmount: stats.totalAmount,
        ordersCount: stats.ordersCount,
      };
    }).sort((a, b) => a.name.localeCompare(b.name));

    const totalAmount = mastersData.reduce((sum, m) => sum + m.totalAmount, 0);

    return {
      success: true,
      data: {
        masters: mastersData,
        totalAmount: parseFloat(totalAmount.toFixed(2)),
      },
    };
  }

  async getHandoverDetails(masterId: number) {
    const master = await this.prisma.master.findUnique({
      where: { id: masterId },
      select: { id: true, name: true, cityIds: true },
    });

    if (!master) {
      throw new NotFoundException('Master not found');
    }

    const submissions = await this.prisma.cashSubmission.findMany({
      where: {
        status: { in: CASH_SUBMISSION_PENDING_STATUSES },
        order: { masterId },
      },
      include: {
        order: {
          select: {
            id: true,
            address: true,
            cityId: true,
            result: true,
            masterChange: true,
            clean: true,
            closingAt: true,
          },
        },
      },
      orderBy: { submittedAt: 'desc' },
    });

    return {
      success: true,
      data: {
        master: {
          id: master.id,
          name: master.name,
          cityIds: master.cityIds,
        },
        submissions: submissions.map((s) => ({
          ...s,
          masterName: master.name,
        })),
      },
    };
  }

  async getProfile(user: any) {
    const masterId = user?.userId;

    if (!masterId) {
      throw new BadRequestException('Master ID not found in token');
    }

    const master = await this.prisma.master.findUnique({
      where: { id: masterId },
      select: {
        id: true,
        name: true,
        cityIds: true,
        status: true,
        note: true,
        chatId: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    if (!master) {
      throw new NotFoundException('Master not found');
    }

    this.logger.log({
      action: 'PROFILE_ACCESSED',
      masterId: master.id,
      by: user.userId,
      timestamp: new Date().toISOString(),
    });

    return {
      success: true,
      data: master,
    };
  }

  async approveMasterHandover(orderId: number, user: any) {
    const directorId = user?.userId;

    if (!directorId) {
      throw new BadRequestException('Director ID not found in token');
    }

    const submission = await this.prisma.cashSubmission.findUnique({
      where: { orderId },
    });

    if (!submission) {
      throw new NotFoundException('Cash submission for this order not found');
    }

    await this.prisma.cashSubmission.update({
      where: { orderId },
      data: {
        status: 'approved',
        approvedBy: directorId,
        approvedAt: new Date(),
      },
    });

    return {
      success: true,
      message: 'Сдача мастера одобрена',
    };
  }

  async rejectMasterHandover(orderId: number, user: any) {
    const directorId = user?.userId;

    if (!directorId) {
      throw new BadRequestException('Director ID not found in token');
    }

    const submission = await this.prisma.cashSubmission.findUnique({
      where: { orderId },
    });

    if (!submission) {
      throw new NotFoundException('Cash submission for this order not found');
    }

    await this.prisma.cashSubmission.update({
      where: { orderId },
      data: {
        status: 'rejected',
        approvedBy: directorId,
        approvedAt: new Date(),
      },
    });

    return {
      success: true,
      message: 'Сдача мастера отклонена',
    };
  }

  async getAllSchedules(user: any, startDate: string, endDate: string) {
    const where: Prisma.MasterWhereInput = {
      status: MASTER_STATUSES.ACTIVE,
    };

    if (user?.role === 'director' && user?.cityIds && user.cityIds.length > 0) {
      where.cityIds = { hasSome: user.cityIds };
    }

    const masters = await this.prisma.master.findMany({
      where,
      select: {
        id: true,
        name: true,
        status: true,
        cityIds: true,
      },
      orderBy: { name: 'asc' },
    });

    const masterIds = masters.map((m) => m.id);

    const schedules = await this.prisma.masterSchedule.findMany({
      where: {
        masterId: { in: masterIds },
        date: {
          gte: new Date(startDate),
          lte: new Date(endDate),
        },
      },
      select: {
        masterId: true,
        date: true,
        status: true,
      },
    });

    const scheduleMap = new Map<number, { date: string; status: string }[]>();
    schedules.forEach((s) => {
      const dateStr = s.date.toISOString().slice(0, 10);
      if (!scheduleMap.has(s.masterId)) {
        scheduleMap.set(s.masterId, []);
      }
      scheduleMap.get(s.masterId)!.push({ date: dateStr, status: s.status });
    });

    return {
      success: true,
      data: {
        masters: masters.map((m) => ({
          id: m.id,
          name: m.name,
          status: m.status,
          cityIds: m.cityIds,
          schedule: scheduleMap.get(m.id) || [],
        })),
        period: { startDate, endDate },
      },
    };
  }

  async getSchedule(masterId: number, startDate?: string, endDate?: string) {
    const master = await this.prisma.master.findUnique({
      where: { id: masterId },
      select: { id: true, name: true },
    });

    if (!master) {
      throw new NotFoundException(`Master with ID ${masterId} not found`);
    }

    const where: Prisma.MasterScheduleWhereInput = { masterId };

    if (startDate || endDate) {
      where.date = {};
      if (startDate) {
        where.date.gte = new Date(startDate);
      }
      if (endDate) {
        where.date.lte = new Date(endDate);
      }
    }

    const schedule = await this.prisma.masterSchedule.findMany({
      where,
      select: {
        id: true,
        date: true,
        status: true,
      },
      orderBy: { date: 'asc' },
    });

    return {
      success: true,
      data: {
        masterId,
        masterName: master.name,
        schedule: schedule.map((s) => ({
          date: s.date.toISOString().split('T')[0],
          status: s.status,
        })),
      },
    };
  }

  async updateSchedule(masterId: number, days: { date: string; status: string }[]) {
    const master = await this.prisma.master.findUnique({
      where: { id: masterId },
      select: { id: true, name: true },
    });

    if (!master) {
      throw new NotFoundException(`Master with ID ${masterId} not found`);
    }

    if (days.length > 0) {
      const values = days.map((day) => ({
        masterId,
        date: new Date(day.date),
        status: day.status,
      }));

      const dates = values.map((v) => v.date);

      await this.prisma.$transaction([
        this.prisma.masterSchedule.deleteMany({
          where: {
            masterId,
            date: { in: dates },
          },
        }),
        this.prisma.masterSchedule.createMany({
          data: values,
          skipDuplicates: true,
        }),
      ]);
    }

    this.logger.log({
      action: 'SCHEDULE_UPDATED',
      masterId,
      masterName: master.name,
      daysCount: days.length,
      timestamp: new Date().toISOString(),
    });

    return {
      success: true,
      message: 'Расписание обновлено',
      data: {
        masterId,
        updatedDays: days.length,
      },
    };
  }

  async getOwnSchedule(user: any, startDate?: string, endDate?: string) {
    const masterId = user?.userId;

    if (!masterId) {
      throw new BadRequestException('Master ID not found in token');
    }

    return this.getSchedule(masterId, startDate, endDate);
  }

  async updateOwnSchedule(user: any, days: { date: string; status: string }[]) {
    const masterId = user?.userId;

    if (!masterId) {
      throw new BadRequestException('Master ID not found in token');
    }

    return this.updateSchedule(masterId, days);
  }

  async getEmployees(query: any, user?: any) {
    const { search, role, page = 1, limit = 50 } = query;
    const { skip, take, page: normalizedPage, limit: normalizedLimit } = this.normalizePagination(page, limit);

    if (search && search.length > 100) {
      throw new BadRequestException('Search query must not exceed 100 characters');
    }

    const mastersWhere: Prisma.MasterWhereInput = search ? {
      OR: [
        { name: { contains: search, mode: 'insensitive' } },
        { login: { contains: search, mode: 'insensitive' } },
      ],
    } : {};

    if (user?.role === 'director' && user?.cityIds && user.cityIds.length > 0) {
      mastersWhere.cityIds = { hasSome: user.cityIds };
    }

    if (role === 'director') {
      return {
        success: true,
        data: [],
        total: 0,
        page: normalizedPage,
        limit: normalizedLimit,
        totalPages: 0,
        message: 'Directors are managed by users-service. Use /api/v1/employees endpoint.',
      };
    }

    const [masters, total] = await Promise.all([
      this.prisma.master.findMany({
        where: mastersWhere,
        skip,
        take,
        select: {
          id: true,
          name: true,
          login: true,
          cityIds: true,
          status: true,
          note: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.master.count({ where: mastersWhere }),
    ]);

    return {
      success: true,
      data: masters.map((m: any) => ({ ...m, role: 'master' })),
      total,
      page: normalizedPage,
      limit: normalizedLimit,
      totalPages: Math.ceil(total / normalizedLimit),
    };
  }

  async updateDocuments(id: number, body: { contract?: string; passport?: string }) {
    const master = await this.prisma.master.findUnique({
      where: { id },
      select: { id: true },
    });

    if (!master) {
      throw new NotFoundException(`Master with ID ${id} not found`);
    }

    const updated = await this.prisma.master.update({
      where: { id },
      data: {
        ...(body.contract !== undefined && { contract: body.contract }),
        ...(body.passport !== undefined && { passport: body.passport }),
      },
      select: {
        id: true,
        name: true,
        contract: true,
        passport: true,
      },
    });

    return {
      success: true,
      message: 'Documents updated successfully',
      data: updated,
    };
  }
}

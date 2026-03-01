import { IsArray, IsDateString, IsIn, IsOptional, IsString, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';

export class ScheduleDayDto {
  @ApiProperty({ example: '2026-01-27', description: 'Дата в формате YYYY-MM-DD' })
  @IsDateString()
  date!: string;

  @ApiProperty({ 
    example: 'working', 
    enum: ['working', 'day_off', 'vacation'],
    description: 'Статус дня расписания'
  })
  @IsString()
  @IsIn(['working', 'day_off', 'vacation'])
  status!: string;
}

export class UpdateScheduleDto {
  @ApiProperty({ type: [ScheduleDayDto], description: 'Массив дней расписания' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ScheduleDayDto)
  days!: ScheduleDayDto[];
}

export class GetScheduleQueryDto {
  @ApiProperty({ example: '2026-01-01', required: false })
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiProperty({ example: '2026-01-31', required: false })
  @IsOptional()
  @IsDateString()
  endDate?: string;
}

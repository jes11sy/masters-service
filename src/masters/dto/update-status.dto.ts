import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty } from 'class-validator';

export enum MasterStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
}

export class UpdateStatusDto {
  @ApiProperty({
    example: 'active',
    description: 'Статус мастера',
    enum: MasterStatus,
  })
  @IsEnum(MasterStatus, {
    message: 'Недопустимое значение статуса. Допустимые: active, inactive',
  })
  @IsNotEmpty({ message: 'Статус обязателен' })
  status!: MasterStatus;
}

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsArray, IsNotEmpty, MinLength, Matches, ValidateIf, IsInt, IsIn } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateMasterDto {
  @ApiProperty({ example: 'Иван Иванов' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: 'master1' })
  @IsString()
  @IsOptional()
  login?: string;

  @ApiPropertyOptional({ 
    example: 'SecureP@ssw0rd',
    description: 'Минимум 8 символов, должен содержать заглавные и строчные буквы, цифры и спецсимволы'
  })
  @ValidateIf(o => o.login !== undefined)
  @IsNotEmpty({ message: 'Пароль обязателен при указании логина' })
  @IsString()
  @MinLength(8, { message: 'Пароль должен содержать минимум 8 символов' })
  @Matches(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/,
    { message: 'Пароль должен содержать заглавные и строчные буквы, цифры и спецсимволы (@$!%*?&)' }
  )
  password?: string;

  @ApiProperty({ example: [1, 2], description: 'ID городов из references_service' })
  @IsArray()
  @IsInt({ each: true })
  @Type(() => Number)
  cityIds!: number[];

  @ApiPropertyOptional({ example: 'active', default: 'active', enum: ['active', 'inactive'] })
  @IsString()
  @IsIn(['active', 'inactive'])
  @IsOptional()
  status?: string;

  @ApiPropertyOptional({ example: 'Опытный мастер' })
  @IsString()
  @IsOptional()
  note?: string;

  @ApiPropertyOptional({ example: '123456789', description: 'Telegram Chat ID' })
  @IsString()
  @IsOptional()
  chatId?: string;

  @ApiPropertyOptional({ example: 'passport.pdf' })
  @IsString()
  @IsOptional()
  passport?: string;

  @ApiPropertyOptional({ example: 'contract.pdf' })
  @IsString()
  @IsOptional()
  contract?: string;
}

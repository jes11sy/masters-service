import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, IsArray, MinLength, Matches, IsInt, IsIn } from 'class-validator';
import { Type } from 'class-transformer';

export class UpdateMasterDto {
  @ApiPropertyOptional({ example: 'Иван Иванов' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional({ example: 'master1' })
  @IsString()
  @IsOptional()
  login?: string;

  @ApiPropertyOptional({ 
    example: 'NewSecureP@ssw0rd',
    description: 'Минимум 8 символов, должен содержать заглавные и строчные буквы, цифры и спецсимволы'
  })
  @IsString()
  @IsOptional()
  @MinLength(8, { message: 'Пароль должен содержать минимум 8 символов' })
  @Matches(
    /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/,
    { message: 'Пароль должен содержать заглавные и строчные буквы, цифры и спецсимволы (@$!%*?&)' }
  )
  password?: string;

  @ApiPropertyOptional({ example: [1, 2], description: 'ID городов из references_service' })
  @IsArray()
  @IsInt({ each: true })
  @Type(() => Number)
  @IsOptional()
  cityIds?: number[];

  @ApiPropertyOptional({ example: 'active', enum: ['active', 'inactive'] })
  @IsString()
  @IsIn(['active', 'inactive'])
  @IsOptional()
  status?: string;

  @ApiPropertyOptional({ example: 'Обновленная заметка' })
  @IsString()
  @IsOptional()
  note?: string;

  @ApiPropertyOptional({ example: '123456789', description: 'Telegram Chat ID' })
  @IsString()
  @IsOptional()
  chatId?: string;

  @ApiPropertyOptional({ example: 'new-passport.pdf' })
  @IsString()
  @IsOptional()
  passport?: string;

  @ApiPropertyOptional({ example: 'new-contract.pdf' })
  @IsString()
  @IsOptional()
  contract?: string;
}

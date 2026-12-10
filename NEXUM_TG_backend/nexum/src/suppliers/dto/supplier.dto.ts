import {
  IsString,
  IsOptional,
  IsEmail,
  IsNumber,
  IsInt,
  Min,
  Max,
  Length,
} from 'class-validator';
import { PartialType } from '@nestjs/swagger';

export class CreateSupplierDto {
  @IsOptional()
  @IsString()
  @Length(1, 20)
  supplierCode?: string;

  @IsOptional()
  @IsString()
  @Length(1, 20)
  reeupCode?: string;

  @IsOptional()
  @IsString()
  @Length(1, 50)
  ircc?: string;

  @IsString()
  @Length(1, 200)
  businessName: string;

  @IsOptional()
  @IsString()
  @Length(1, 200)
  tradeName?: string;

  @IsOptional()
  @IsString()
  @Length(1, 20)
  nit?: string;

  @IsOptional()
  @IsString()
  @Length(1, 50)
  taxId?: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  contactPerson?: string;

  @IsOptional()
  @IsString()
  @Length(1, 20)
  contactPhone?: string;

  @IsOptional()
  @IsEmail()
  contactEmail?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  city?: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  province?: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  country?: string;

  @IsOptional()
  @IsString()
  @Length(1, 50)
  paymentTerms?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  creditLimit?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  rating?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateSupplierDto extends PartialType(CreateSupplierDto) {}
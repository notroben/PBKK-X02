import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsUUID,
  ValidateNested,
} from 'class-validator';

export class AddonRuleDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  addonId: string;

  @ApiProperty({ description: 'Whether the service offers this add-on.' })
  @IsBoolean()
  isEnabled: boolean;

  @ApiProperty({ description: 'Offered only with a top-tier package.' })
  @IsBoolean()
  requiresTopTier: boolean;
}

/** The whole set of add-on rules for one service. Whatever is not listed stops being offered. */
export class ReplaceAddonRulesDto {
  @ApiProperty({ type: [AddonRuleDto] })
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique((rule: AddonRuleDto) => rule.addonId)
  @ValidateNested({ each: true })
  @Type(() => AddonRuleDto)
  rules: AddonRuleDto[];
}

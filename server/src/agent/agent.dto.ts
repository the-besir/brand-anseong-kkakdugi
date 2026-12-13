import {
  IsArray,
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
} from 'class-validator';
import { AGENT_JOB_KINDS, type AgentJobKind } from '@the-besir/shared';

export class HeartbeatDto {
  @IsString() name!: string;
  @IsString() version!: string;
  @IsArray()
  @IsIn(AGENT_JOB_KINDS, { each: true })
  capabilities!: AgentJobKind[];
  @IsArray() @IsString({ each: true }) running!: string[];
}

export class JobResultDto {
  @IsObject() result!: Record<string, unknown>;
}

export class JobFailDto {
  @IsString() error!: string;
  @IsBoolean() retryable!: boolean;
  @IsOptional() @IsArray() @IsString({ each: true }) artifacts?: string[];
}

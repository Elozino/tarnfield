import { Module } from '@nestjs/common';
import { SubmissionsModule } from '../submissions/submissions.module.js';
import { RecordsController } from './records.controller.js';

@Module({ imports: [SubmissionsModule], controllers: [RecordsController] })
export class RecordsModule {}

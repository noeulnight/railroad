import { CacheModule } from '@nestjs/cache-manager';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { korailConfig } from './config/configs/korail.config';
import { serverConfig } from './config/configs/server.config';
import { configurationValidationSchema } from './config/configuration.validation';
import { KorailModule } from './korail/korail.module';
import { McpModule } from './mcp/mcp.module';
import { PublicApiModule } from './public-api/public-api.module';
import { RailwayMapModule } from './railway-map/railway-map.module';
import { StationModule } from './station/station.module';
import { TrainModule } from './train/train.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [serverConfig, korailConfig],
      validationSchema: configurationValidationSchema,
    }),
    CacheModule.register({ isGlobal: true }),
    TrainModule,
    StationModule,
    KorailModule,
    PublicApiModule,
    RailwayMapModule,
    McpModule,
  ],
})
export class AppModule {}

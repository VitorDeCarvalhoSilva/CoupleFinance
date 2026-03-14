import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as fs from 'fs';
import { join } from 'path';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  const config = new DocumentBuilder()
    .setTitle('CoupleFinance API')
    .setDescription('Documentação das rotas do backend do CoupleFinance')
    .setVersion('1.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  // Exportar o arquivo swagger-json
  fs.writeFileSync(
    join(__dirname, '..', 'swagger-spec.json'),
    JSON.stringify(document, null, 2),
  );

  await app.listen(process.env.PORT ?? 3000);
}
bootstrap();

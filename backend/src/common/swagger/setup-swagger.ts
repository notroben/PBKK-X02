import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

/** Swagger UI lives here; the raw OpenAPI document is at `${DOCS_PATH}-json`. */
export const DOCS_PATH = 'api/docs';

/** Must run after the global prefix is set, so the documented paths include `/api/v1`. */
export function setupSwagger(app: INestApplication): void {
  const options = new DocumentBuilder()
    .setTitle('FotoMpel API')
    .setDescription(
      'Event-service booking platform. The business rules behind these endpoints are in TECHNICAL_DESIGN.md.',
    )
    .setVersion('0.1')
    .addBearerAuth()
    .build();
  SwaggerModule.setup(
    DOCS_PATH,
    app,
    SwaggerModule.createDocument(app, options),
  );
}

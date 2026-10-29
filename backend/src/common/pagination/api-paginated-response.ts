import { applyDecorators, type Type } from '@nestjs/common';
import { ApiExtraModels, ApiOkResponse, getSchemaPath } from '@nestjs/swagger';
import { PageMeta } from './paginated';

/**
 * Documents a list endpoint's `{ data: Item[], meta }` envelope in Swagger. The envelope is
 * generic, which Swagger cannot express on its own, so the schema is spelled out here once.
 */
export const ApiPaginatedResponse = <Item extends Type<unknown>>(item: Item) =>
  applyDecorators(
    ApiExtraModels(PageMeta, item),
    ApiOkResponse({
      schema: {
        required: ['data', 'meta'],
        properties: {
          data: { type: 'array', items: { $ref: getSchemaPath(item) } },
          meta: { $ref: getSchemaPath(PageMeta) },
        },
      },
    }),
  );

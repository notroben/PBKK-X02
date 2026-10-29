import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Phase 2: the catalogue. Generated from the entities and not edited by hand. Worth knowing when
 * reading it: a service cannot be deleted while it has packages, and an add-on cannot be deleted
 * while a service offers it (both RESTRICT, which the API turns into `409 IN_USE`), but a
 * service's add-on rules go with the service (CASCADE).
 */
export class CreateCatalogue1793213642493 implements MigrationInterface {
  name = 'CreateCatalogue1793213642493';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "addons" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "code" character varying(40) NOT NULL, "label" character varying(80) NOT NULL, "price" bigint NOT NULL, "unit" character varying(30) NOT NULL, "max_qty" integer, "cap_by_duration" boolean NOT NULL DEFAULT false, "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "addons_code_uq" UNIQUE ("code"), CONSTRAINT "addons_max_qty_chk" CHECK ("max_qty" IS NULL OR "max_qty" >= 1), CONSTRAINT "addons_price_chk" CHECK ("price" >= 0), CONSTRAINT "PK_cd49fb3dc0558f02cb6fe6cc138" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "services" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "slug" character varying(60) NOT NULL, "name" character varying(80) NOT NULL, "tagline" character varying(160) NOT NULL DEFAULT '', "description" text NOT NULL DEFAULT '', "sort_order" integer NOT NULL DEFAULT '0', "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "services_slug_uq" UNIQUE ("slug"), CONSTRAINT "PK_ba2d347a3168a296416c6c5ccb2" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "service_addons" ("service_id" uuid NOT NULL, "addon_id" uuid NOT NULL, "is_enabled" boolean NOT NULL DEFAULT true, "requires_top_tier" boolean NOT NULL DEFAULT false, CONSTRAINT "PK_bed1f8eb0a7d39db01130987c93" PRIMARY KEY ("service_id", "addon_id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "service_addons_addon_idx" ON "service_addons" ("addon_id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "packages" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "service_id" uuid NOT NULL, "code" character varying(40) NOT NULL, "label" character varying(80) NOT NULL, "duration_hours" smallint NOT NULL, "price" bigint NOT NULL, "is_top_tier" boolean NOT NULL DEFAULT false, "is_active" boolean NOT NULL DEFAULT true, "sort_order" integer NOT NULL DEFAULT '0', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "packages_service_code_uq" UNIQUE ("service_id", "code"), CONSTRAINT "packages_duration_chk" CHECK ("duration_hours" BETWEEN 1 AND 24), CONSTRAINT "packages_price_chk" CHECK ("price" >= 0), CONSTRAINT "PK_020801f620e21f943ead9311c98" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_addons" ADD CONSTRAINT "FK_6e71f711fb858ddb69b26b1628e" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_addons" ADD CONSTRAINT "FK_75c6f86f9142c8ecb2901c515a7" FOREIGN KEY ("addon_id") REFERENCES "addons"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "packages" ADD CONSTRAINT "FK_066c8f04fb6d7a99cc0b1d31ed1" FOREIGN KEY ("service_id") REFERENCES "services"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "packages" DROP CONSTRAINT "FK_066c8f04fb6d7a99cc0b1d31ed1"`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_addons" DROP CONSTRAINT "FK_75c6f86f9142c8ecb2901c515a7"`,
    );
    await queryRunner.query(
      `ALTER TABLE "service_addons" DROP CONSTRAINT "FK_6e71f711fb858ddb69b26b1628e"`,
    );
    await queryRunner.query(`DROP TABLE "packages"`);
    await queryRunner.query(`DROP INDEX "public"."service_addons_addon_idx"`);
    await queryRunner.query(`DROP TABLE "service_addons"`);
    await queryRunner.query(`DROP TABLE "services"`);
    await queryRunner.query(`DROP TABLE "addons"`);
  }
}

import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Phase 3: the cities and the calendar of special days. Generated from the entities and not edited
 * by hand. Worth knowing when reading it: `availability_slots` has no row for an ordinary day (a
 * missing row means "open, at the city's capacity"), and `UNIQUE (location_id, date)` is what lets
 * two requests both ask for the same day's row without making two of them. A city's slots go with
 * the city (CASCADE); once orders exist they will refuse the city's deletion on their own.
 */
export class CreateLocationsAndSlots1793684515595 implements MigrationInterface {
  name = 'CreateLocationsAndSlots1793684515595';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "locations" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "slug" character varying(60) NOT NULL, "name" character varying(80) NOT NULL, "daily_capacity" integer NOT NULL, "is_active" boolean NOT NULL DEFAULT true, "sort_order" integer NOT NULL DEFAULT '0', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "locations_slug_uq" UNIQUE ("slug"), CONSTRAINT "locations_capacity_chk" CHECK ("daily_capacity" > 0), CONSTRAINT "PK_7cc1c9e3853b94816c094825e74" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "availability_slots" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "location_id" uuid NOT NULL, "date" date NOT NULL, "is_blocked" boolean NOT NULL DEFAULT false, "capacity_override" integer, "note" character varying(200), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "availability_slots_location_date_uq" UNIQUE ("location_id", "date"), CONSTRAINT "availability_slots_capacity_chk" CHECK ("capacity_override" IS NULL OR "capacity_override" > 0), CONSTRAINT "PK_70765e8e17c8f6374060d70589a" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "availability_slots" ADD CONSTRAINT "FK_cf82e03ea06af498d4ac82be9d6" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "availability_slots" DROP CONSTRAINT "FK_cf82e03ea06af498d4ac82be9d6"`,
    );
    await queryRunner.query(`DROP TABLE "availability_slots"`);
    await queryRunner.query(`DROP TABLE "locations"`);
  }
}

import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePaymentsAndFiles1794840814268 implements MigrationInterface {
  name = 'CreatePaymentsAndFiles1794840814268';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "files" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "stored_name" character varying(60) NOT NULL, "original_name" character varying(200) NOT NULL, "mime_type" character varying(60) NOT NULL, "size_bytes" integer NOT NULL, "uploaded_by" uuid NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "files_stored_name_uq" UNIQUE ("stored_name"), CONSTRAINT "files_size_chk" CHECK ("size_bytes" > 0), CONSTRAINT "PK_6c16b9093a142e0e7613b04a3d9" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."payment_method" AS ENUM('bank_transfer', 'cash', 'other')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."payment_status" AS ENUM('pending', 'settled', 'rejected')`,
    );
    await queryRunner.query(
      `CREATE TABLE "payments" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "order_id" uuid NOT NULL, "method" "public"."payment_method" NOT NULL DEFAULT 'bank_transfer', "amount" bigint NOT NULL, "status" "public"."payment_status" NOT NULL DEFAULT 'pending', "paid_on" date NOT NULL, "proof_file_id" uuid, "submitted_by" uuid NOT NULL, "reviewed_by" uuid, "reviewed_at" TIMESTAMP WITH TIME ZONE, "reject_reason" character varying(300), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "payments_reject_reason_chk" CHECK (("status" = 'rejected') = ("reject_reason" IS NOT NULL)), CONSTRAINT "payments_reviewer_chk" CHECK (("reviewed_by" IS NULL) = ("reviewed_at" IS NULL)), CONSTRAINT "payments_reviewed_chk" CHECK (("status" = 'pending') = ("reviewed_at" IS NULL)), CONSTRAINT "payments_amount_chk" CHECK ("amount" > 0), CONSTRAINT "PK_197ab7af18c93fbb0c9b28b4a59" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "payments_pending_idx" ON "payments" ("created_at") WHERE "status" = 'pending'`,
    );
    await queryRunner.query(
      `CREATE INDEX "payments_order_idx" ON "payments" ("order_id", "created_at") `,
    );
    await queryRunner.query(`ALTER TABLE "invoices" ADD "payment_id" uuid`);
    await queryRunner.query(
      `ALTER TABLE "invoices" ADD CONSTRAINT "invoices_payment_uq" UNIQUE ("payment_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "orders" ADD CONSTRAINT "orders_partially_paid_chk" CHECK ("status" <> 'partially_paid' OR ("amount_paid" > 0 AND "amount_paid" < "total"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "orders" ADD CONSTRAINT "orders_paid_chk" CHECK ("status" <> 'paid' OR "amount_paid" = "total")`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" ADD CONSTRAINT "invoices_payment_chk" CHECK (("payment_id" IS NULL) = ("seq" = 1))`,
    );
    await queryRunner.query(
      `ALTER TABLE "files" ADD CONSTRAINT "FK_63c92c51cd7fd95c2d79d709b61" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD CONSTRAINT "FK_b2f7b823a21562eeca20e72b006" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD CONSTRAINT "FK_513941e6e3640d6ee8eaac49b04" FOREIGN KEY ("proof_file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD CONSTRAINT "FK_eac04eac1ca8fad7e3c51e478a4" FOREIGN KEY ("submitted_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD CONSTRAINT "FK_9753b8e19c636406e4aeab6d32c" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" ADD CONSTRAINT "FK_02781c49b25ceb502571f0315f6" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP CONSTRAINT "FK_02781c49b25ceb502571f0315f6"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP CONSTRAINT "FK_9753b8e19c636406e4aeab6d32c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP CONSTRAINT "FK_eac04eac1ca8fad7e3c51e478a4"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP CONSTRAINT "FK_513941e6e3640d6ee8eaac49b04"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP CONSTRAINT "FK_b2f7b823a21562eeca20e72b006"`,
    );
    await queryRunner.query(
      `ALTER TABLE "files" DROP CONSTRAINT "FK_63c92c51cd7fd95c2d79d709b61"`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP CONSTRAINT "invoices_payment_chk"`,
    );
    await queryRunner.query(
      `ALTER TABLE "orders" DROP CONSTRAINT "orders_paid_chk"`,
    );
    await queryRunner.query(
      `ALTER TABLE "orders" DROP CONSTRAINT "orders_partially_paid_chk"`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP CONSTRAINT "invoices_payment_uq"`,
    );
    await queryRunner.query(`ALTER TABLE "invoices" DROP COLUMN "payment_id"`);
    await queryRunner.query(`DROP INDEX "public"."payments_order_idx"`);
    await queryRunner.query(`DROP INDEX "public"."payments_pending_idx"`);
    await queryRunner.query(`DROP TABLE "payments"`);
    await queryRunner.query(`DROP TYPE "public"."payment_status"`);
    await queryRunner.query(`DROP TYPE "public"."payment_method"`);
    await queryRunner.query(`DROP TABLE "files"`);
  }
}

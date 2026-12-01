import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Voiding a payment (the `voided` status, who/when/why, and the void invoice) and the index of the
 * expiry sweep.
 *
 * Edited by hand after `migration:generate`: a `CHECK` or a partial index that compares `status`
 * with a value is tied to the old enum type, so PostgreSQL refuses to change the column's type
 * while they exist. They are dropped before the change and created again after it.
 */
export class AddPaymentVoidAndOrderExpiry1796115777891 implements MigrationInterface {
  name = 'AddPaymentVoidAndOrderExpiry1796115777891';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "payments" ADD "voided_by" uuid`);
    await queryRunner.query(
      `ALTER TABLE "payments" ADD "voided_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD "void_reason" character varying(300)`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."invoice_status" AS ENUM('issued', 'void')`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" ADD "status" "public"."invoice_status" NOT NULL DEFAULT 'issued'`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" ADD "void_reason" character varying(300)`,
    );
    await this.changePaymentStatuses(queryRunner, [
      'pending',
      'settled',
      'rejected',
      'voided',
    ]);
    await queryRunner.query(
      `CREATE INDEX "orders_expiry_idx" ON "orders" ("expires_at") WHERE "status" = 'awaiting_payment' AND "holds_date" = false`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD CONSTRAINT "payments_void_reason_chk" CHECK (("void_reason" IS NULL) = ("voided_at" IS NULL))`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD CONSTRAINT "payments_voider_chk" CHECK (("voided_by" IS NULL) = ("voided_at" IS NULL))`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD CONSTRAINT "payments_voided_chk" CHECK (("status" = 'voided') = ("voided_at" IS NOT NULL))`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" ADD CONSTRAINT "invoices_void_chk" CHECK (("status" = 'void') = ("void_reason" IS NOT NULL))`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD CONSTRAINT "FK_499afd81c41c0d58ce9ed252fa0" FOREIGN KEY ("voided_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  /** Fails, on purpose, if any payment is voided: the old schema has no way to say so. */
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "payments" DROP CONSTRAINT "FK_499afd81c41c0d58ce9ed252fa0"`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP CONSTRAINT "invoices_void_chk"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP CONSTRAINT "payments_voided_chk"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP CONSTRAINT "payments_voider_chk"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP CONSTRAINT "payments_void_reason_chk"`,
    );
    await queryRunner.query(`DROP INDEX "public"."orders_expiry_idx"`);
    await this.changePaymentStatuses(queryRunner, [
      'pending',
      'settled',
      'rejected',
    ]);
    await queryRunner.query(`ALTER TABLE "invoices" DROP COLUMN "void_reason"`);
    await queryRunner.query(`ALTER TABLE "invoices" DROP COLUMN "status"`);
    await queryRunner.query(`DROP TYPE "public"."invoice_status"`);
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN "void_reason"`);
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN "voided_at"`);
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN "voided_by"`);
  }

  /** Replaces the enum type of `payments.status` with one that holds exactly `values`. */
  private async changePaymentStatuses(
    queryRunner: QueryRunner,
    values: string[],
  ): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "payments" DROP CONSTRAINT "payments_reviewed_chk"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP CONSTRAINT "payments_reject_reason_chk"`,
    );
    await queryRunner.query(`DROP INDEX "public"."payments_pending_idx"`);

    await queryRunner.query(
      `ALTER TYPE "public"."payment_status" RENAME TO "payment_status_old"`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."payment_status" AS ENUM(${values.map((value) => `'${value}'`).join(', ')})`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ALTER COLUMN "status" DROP DEFAULT`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ALTER COLUMN "status" TYPE "public"."payment_status" USING "status"::"text"::"public"."payment_status"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ALTER COLUMN "status" SET DEFAULT 'pending'`,
    );
    await queryRunner.query(`DROP TYPE "public"."payment_status_old"`);

    await queryRunner.query(
      `CREATE INDEX "payments_pending_idx" ON "payments" ("created_at") WHERE "status" = 'pending'`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD CONSTRAINT "payments_reviewed_chk" CHECK (("status" = 'pending') = ("reviewed_at" IS NULL))`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD CONSTRAINT "payments_reject_reason_chk" CHECK (("status" = 'rejected') = ("reject_reason" IS NOT NULL))`,
    );
  }
}

import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Phase 4: orders, their lines, the invoices, and the email outbox. Generated from the entities,
 * then one statement was added by hand: `order_code_seq`, the counter behind the order code
 * (`FM-2026-0142`). TypeORM has no way to declare a sequence, and `migration:generate` does not
 * mind it. A sequence is not rolled back with a transaction, so an order that fails to save still
 * used a number: gaps in the codes are normal (design §5.1).
 *
 * Worth knowing when reading it: `order_items` has no foreign key to the catalogue (an order
 * copies what it bought); the orders' foreign keys to users and cities are RESTRICT; and the
 * `orders_slot_idx` index holds only orders that hold a day, which is all the calendar counts.
 */
export class CreateOrdersInvoicesAndOutbox1794833064834 implements MigrationInterface {
  name = 'CreateOrdersInvoicesAndOutbox1794833064834';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE SEQUENCE "order_code_seq" START 1`);
    await queryRunner.query(
      `CREATE TYPE "public"."order_item_kind" AS ENUM('package', 'addon')`,
    );
    await queryRunner.query(
      `CREATE TABLE "order_items" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "order_id" uuid NOT NULL, "position" smallint NOT NULL, "kind" "public"."order_item_kind" NOT NULL, "ref_code" character varying(40) NOT NULL, "label" character varying(80) NOT NULL, "qty" integer NOT NULL, "unit_price" bigint NOT NULL, "line_total" bigint NOT NULL, CONSTRAINT "order_items_line_total_chk" CHECK ("line_total" = "unit_price" * "qty"), CONSTRAINT "order_items_unit_price_chk" CHECK ("unit_price" >= 0), CONSTRAINT "order_items_qty_chk" CHECK ("qty" > 0), CONSTRAINT "PK_005269d8574e6fac0493715c308" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "order_items_order_idx" ON "order_items" ("order_id", "position") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."order_status" AS ENUM('awaiting_payment', 'partially_paid', 'paid', 'cancelled', 'expired')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."payment_choice" AS ENUM('full', 'dp')`,
    );
    await queryRunner.query(
      `CREATE TABLE "orders" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "code" character varying(20) NOT NULL, "user_id" uuid NOT NULL, "customer_name" character varying(100) NOT NULL, "customer_whatsapp" character varying(15) NOT NULL, "billing_name" character varying(100), "billing_address" character varying(300), "location_id" uuid NOT NULL, "event_date" date NOT NULL, "event_start_time" TIME NOT NULL, "event_address" character varying(300) NOT NULL, "status" "public"."order_status" NOT NULL DEFAULT 'awaiting_payment', "total" bigint NOT NULL, "payment_choice" "public"."payment_choice" NOT NULL, "dp_required" bigint NOT NULL, "amount_paid" bigint NOT NULL DEFAULT '0', "balance_due_by" date, "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL, "holds_date" boolean NOT NULL DEFAULT false, "cancelled_at" TIMESTAMP WITH TIME ZONE, "cancel_reason" character varying(200), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "orders_code_uq" UNIQUE ("code"), CONSTRAINT "orders_cancelled_chk" CHECK (("status" = 'cancelled') = ("cancelled_at" IS NOT NULL)), CONSTRAINT "orders_balance_due_chk" CHECK (("payment_choice" = 'dp') = ("balance_due_by" IS NOT NULL)), CONSTRAINT "orders_holds_date_chk" CHECK (NOT "holds_date" OR "amount_paid" >= "dp_required"), CONSTRAINT "orders_amount_paid_chk" CHECK ("amount_paid" BETWEEN 0 AND "total"), CONSTRAINT "orders_dp_required_chk" CHECK ("dp_required" BETWEEN 0 AND "total"), CONSTRAINT "orders_total_chk" CHECK ("total" >= 0), CONSTRAINT "PK_710e2d4957aa5878dfe94e4ac2f" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "orders_slot_idx" ON "orders" ("location_id", "event_date") WHERE "holds_date" = true`,
    );
    await queryRunner.query(
      `CREATE INDEX "orders_event_date_idx" ON "orders" ("event_date") `,
    );
    await queryRunner.query(
      `CREATE INDEX "orders_user_idx" ON "orders" ("user_id", "created_at") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."outbox_status" AS ENUM('pending', 'sent', 'failed')`,
    );
    await queryRunner.query(
      `CREATE TABLE "email_outbox" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "dedupe_key" character varying(120), "to_email" character varying(254) NOT NULL, "template" character varying(60) NOT NULL, "payload" jsonb NOT NULL, "status" "public"."outbox_status" NOT NULL DEFAULT 'pending', "attempts" integer NOT NULL DEFAULT '0', "next_attempt_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "last_error" text, "sent_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "email_outbox_dedupe_uq" UNIQUE ("dedupe_key"), CONSTRAINT "PK_b6fbfc201f705fbf1ac87bd7197" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "email_outbox_due_idx" ON "email_outbox" ("next_attempt_at") WHERE "status" = 'pending'`,
    );
    await queryRunner.query(
      `CREATE TABLE "invoices" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "order_id" uuid NOT NULL, "seq" smallint NOT NULL, "number" character varying(30) NOT NULL, "snapshot" jsonb NOT NULL, "issued_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "invoices_order_seq_uq" UNIQUE ("order_id", "seq"), CONSTRAINT "invoices_number_uq" UNIQUE ("number"), CONSTRAINT "invoices_seq_chk" CHECK ("seq" >= 1), CONSTRAINT "PK_668cef7c22a427fd822cc1be3ce" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "order_items" ADD CONSTRAINT "FK_145532db85752b29c57d2b7b1f1" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "orders" ADD CONSTRAINT "FK_a922b820eeef29ac1c6800e826a" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "orders" ADD CONSTRAINT "FK_90e29013d1252e005e70beb4f46" FOREIGN KEY ("location_id") REFERENCES "locations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" ADD CONSTRAINT "FK_ea83c3b911906a3578de2340fdf" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP CONSTRAINT "FK_ea83c3b911906a3578de2340fdf"`,
    );
    await queryRunner.query(
      `ALTER TABLE "orders" DROP CONSTRAINT "FK_90e29013d1252e005e70beb4f46"`,
    );
    await queryRunner.query(
      `ALTER TABLE "orders" DROP CONSTRAINT "FK_a922b820eeef29ac1c6800e826a"`,
    );
    await queryRunner.query(
      `ALTER TABLE "order_items" DROP CONSTRAINT "FK_145532db85752b29c57d2b7b1f1"`,
    );
    await queryRunner.query(`DROP TABLE "invoices"`);
    await queryRunner.query(`DROP INDEX "public"."email_outbox_due_idx"`);
    await queryRunner.query(`DROP TABLE "email_outbox"`);
    await queryRunner.query(`DROP TYPE "public"."outbox_status"`);
    await queryRunner.query(`DROP INDEX "public"."orders_user_idx"`);
    await queryRunner.query(`DROP INDEX "public"."orders_event_date_idx"`);
    await queryRunner.query(`DROP INDEX "public"."orders_slot_idx"`);
    await queryRunner.query(`DROP TABLE "orders"`);
    await queryRunner.query(`DROP TYPE "public"."payment_choice"`);
    await queryRunner.query(`DROP TYPE "public"."order_status"`);
    await queryRunner.query(`DROP INDEX "public"."order_items_order_idx"`);
    await queryRunner.query(`DROP TABLE "order_items"`);
    await queryRunner.query(`DROP TYPE "public"."order_item_kind"`);
    await queryRunner.query(`DROP SEQUENCE "order_code_seq"`);
  }
}

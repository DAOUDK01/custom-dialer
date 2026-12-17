/**
 * Creates a company (tenant) and its first admin, or adds an admin to an
 * existing company. There is no public sign-up: this is how the first
 * account of a company is made.
 *
 *   npm run admin:create
 *
 * Everything is prompted interactively; the password is read without echo,
 * so it never lands in shell history, files or environment variables.
 */
import 'dotenv/config';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { PasswordHasher } from '@nestjs/authentication';
import { PrismaPg } from '@prisma/adapter-pg';
import { z } from 'zod';
import { emailSchema, newPasswordSchema } from '../auth/auth.schemas.js';
import { isUniqueViolation } from '../common/prisma-errors.js';
import { PrismaClient } from '../generated/prisma/client.js';

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lowercase letters, digits and single dashes')
  .min(2)
  .max(60);
const nameSchema = z.string().trim().min(1).max(80);

/** stdout that can be muted while the password is typed. */
class MutableStdout extends Writable {
  muted = false;
  override _write(chunk: Buffer, _enc: BufferEncoding, done: () => void) {
    if (!this.muted) process.stdout.write(chunk);
    done();
  }
}

const out = new MutableStdout();
const rl = createInterface({ input: process.stdin, output: out, terminal: process.stdin.isTTY });

async function ask<T>(question: string, schema: z.ZodType<T>, fallback?: string): Promise<T> {
  for (;;) {
    const suffix = fallback ? ` [${fallback}]` : '';
    const raw = (await rl.question(`${question}${suffix}: `)) || fallback || '';
    const parsed = schema.safeParse(raw);
    if (parsed.success) return parsed.data;
    console.log(`  ✗ ${parsed.error.issues[0]?.message ?? 'Invalid value'}`);
  }
}

async function askSecret(question: string): Promise<string> {
  process.stdout.write(`${question}: `);
  out.muted = true;
  try {
    return await rl.question('');
  } finally {
    out.muted = false;
    process.stdout.write('\n');
  }
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set (backend/.env)');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

  try {
    console.log('\nCreate an admin account\n');
    const companyName = await ask('Company name', nameSchema.max(120));
    const slug = await ask('Company handle (slug)', slugSchema, slugify(companyName));
    const firstName = await ask('Admin first name', nameSchema);
    const lastName = await ask('Admin last name', nameSchema);
    const email = await ask('Admin email', emailSchema);

    let password: string;
    for (;;) {
      password = await askSecret('Password (min 12 characters, hidden)');
      const check = newPasswordSchema.safeParse(password);
      if (!check.success) {
        console.log(`  ✗ ${check.error.issues[0]?.message}`);
        continue;
      }
      if ((await askSecret('Repeat password')) !== password) {
        console.log('  ✗ Passwords do not match');
        continue;
      }
      break;
    }

    const passwordHash = await new PasswordHasher().hash(password);

    const result = await prisma.$transaction(async (tx) => {
      const company =
        (await tx.company.findUnique({ where: { slug } })) ??
        (await tx.company.create({ data: { name: companyName, slug } }));
      const user = await tx.user.create({
        data: { companyId: company.id, email, passwordHash, role: 'ADMIN', firstName, lastName },
        select: { id: true, email: true },
      });
      await tx.auditLog.create({
        data: {
          companyId: company.id,
          actorUserId: null,
          action: 'user.create',
          entityType: 'user',
          entityId: user.id,
          metadata: { email: user.email, role: 'ADMIN', via: 'cli' },
        },
      });
      return { company, user };
    });

    console.log(`\n✓ Admin ${result.user.email} created in company "${result.company.name}" (${result.company.slug}).`);
    console.log('  Sign in at the web app with this email and password.\n');
  } catch (error) {
    if (isUniqueViolation(error)) {
      console.error('\n✗ A user with this email already exists.\n');
      process.exitCode = 1;
    } else {
      throw error;
    }
  } finally {
    rl.close();
    await prisma.$disconnect();
  }
}

await main();

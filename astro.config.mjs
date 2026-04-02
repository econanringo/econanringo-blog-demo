import node from "@astrojs/node";
import react from "@astrojs/react";
import { auditLogPlugin } from "@emdash-cms/plugin-audit-log";
import { defineConfig } from "astro/config";
import emdash, { s3 } from "emdash/astro";
import { postgres } from "emdash/db";
import { loadEnv } from "vite";

/**
 * astro.config 読み込み時は process.env に .env が載らないことがあるため、Vite の loadEnv で取り込む
 */
function getEnv() {
	const mode = process.env.NODE_ENV === "production" ? "production" : "development";
	return { ...process.env, ...loadEnv(mode, process.cwd(), "") };
}

/** Supabase / Prisma テンプレで使う名前の揺れを吸収する */
function resolveDatabaseUrl(env) {
	const raw =
		env.DATABASE_URL ||
		env.POSTGRES_URL ||
		env.POSTGRES_PRISMA_URL ||
		env.SUPABASE_DB_URL ||
		"";
	return typeof raw === "string" ? raw.trim() : "";
}

/**
 * Supabase Storage の S3 互換エンドポイント（ダッシュボード → Storage → S3 でキー発行）
 * @see https://supabase.com/docs/guides/storage/s3/authentication
 */
function supabaseStorageFromEnv(env) {
	const baseUrl = env.SUPABASE_URL?.replace(/\/$/, "");
	const bucket = env.SUPABASE_STORAGE_BUCKET;
	const region = env.SUPABASE_REGION;
	const accessKeyId = env.SUPABASE_S3_ACCESS_KEY_ID;
	const secretAccessKey = env.SUPABASE_S3_SECRET_ACCESS_KEY;
	if (!baseUrl || !bucket || !region || !accessKeyId || !secretAccessKey) {
		throw new Error(
			"Supabase Storage: .env に SUPABASE_URL, SUPABASE_STORAGE_BUCKET, SUPABASE_REGION, SUPABASE_S3_ACCESS_KEY_ID, SUPABASE_S3_SECRET_ACCESS_KEY を設定してください。",
		);
	}
	let hostname;
	try {
		hostname = new URL(baseUrl).hostname;
	} catch {
		throw new Error("Supabase Storage: SUPABASE_URL は https://xxxx.supabase.co 形式にしてください。");
	}
	const projectRef = hostname.replace(/\.supabase\.co$/i, "");
	if (!projectRef || projectRef === hostname) {
		throw new Error("Supabase Storage: SUPABASE_URL のホストは *.supabase.co である必要があります。");
	}
	const endpoint = `https://${projectRef}.storage.supabase.co/storage/v1/s3`;
	const publicUrl = `${baseUrl}/storage/v1/object/public/${bucket}`;
	return { endpoint, bucket, region, accessKeyId, secretAccessKey, publicUrl };
}

const env = getEnv();
const databaseUrl = resolveDatabaseUrl(env);
if (!databaseUrl) {
	throw new Error(
		"DATABASE_URL が空です。.env に Supabase の Postgres 接続 URI を設定してください（例: Project Settings → Database → URI）。変数名は DATABASE_URL。ストレージ用の SUPABASE_URL だけでは DB には接続されません。",
	);
}

export default defineConfig({
	output: "server",
	adapter: node({
		mode: "standalone",
	}),
	image: {
		layout: "constrained",
		responsiveStyles: true,
	},
	integrations: [
		react(),
		emdash({
			database: postgres({
				connectionString: databaseUrl,
			}),
			storage: s3(supabaseStorageFromEnv(env)),
			plugins: [auditLogPlugin()],
		}),
	],
	devToolbar: { enabled: false },
});

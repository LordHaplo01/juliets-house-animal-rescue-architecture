import { defineEnvVars } from '@sveltejs/kit/env';

// Checked together when the application starts, in configuration.ts, so an
// operator sees every problem at once and never the value that caused it.
const checkedAtStart = (value: string | undefined) => value;

export const variables = defineEnvVars({
	ORIGIN: { schema: checkedAtStart, description: 'The public address, without a path' },
	DATABASE_HOST: { schema: checkedAtStart },
	DATABASE_PORT: { schema: checkedAtStart },
	DATABASE_NAME: { schema: checkedAtStart },
	DATABASE_APP_USER: { schema: checkedAtStart, description: 'The application account, not the migration account' },
	DATABASE_APP_PASSWORD_FILE: { schema: checkedAtStart, description: 'A file that holds the password' },
	OIDC_ISSUER: { schema: checkedAtStart, description: 'The sign-in provider, exactly as it names itself' },
	OIDC_CLIENT_ID: { schema: checkedAtStart },
	OIDC_CLIENT_SECRET: { schema: checkedAtStart, description: 'The client secret. If it is blank, the file below is used' },
	OIDC_CLIENT_SECRET_FILE: { schema: checkedAtStart, description: 'A file that holds the client secret' },
	SETTINGS_FILE: { schema: checkedAtStart, description: 'The private settings file' },
	PHOTO_DIRECTORY: { schema: checkedAtStart, description: 'The folder that holds photos' },
	INTAKE_ASSISTANT_URL: { schema: checkedAtStart, description: 'Optional. The intake assistant workflow, on the private network' },
	INTAKE_ASSISTANT_SECRET: { schema: checkedAtStart, description: 'Optional. Without it, the assistant is hidden' },
	BODY_SIZE_LIMIT: { schema: checkedAtStart, description: 'The largest request, such as 26M. Read by the production server' }
});

import Joi from 'joi';

export const configurationValidationSchema = Joi.object({
  PORT: Joi.number().port().default(3000),
  KORAIL_PROXY_URL: Joi.string()
    .uri({
      scheme: [
        'http',
        'https',
        'socks',
        'socks4',
        'socks4a',
        'socks5',
        'socks5h',
      ],
    })
    .allow('')
    .optional(),
  KORAIL_HTTP_TIMEOUT_MS: Joi.number()
    .integer()
    .min(1_000)
    .max(60_000)
    .default(10_000),
  WEBSHARE_API_KEY: Joi.string().allow('').optional(),
  WEBSHARE_PROXY_MODE: Joi.string()
    .valid('direct', 'backbone')
    .default('direct'),
  WEBSHARE_PROXY_PAGE_SIZE: Joi.number().integer().min(1).max(100).default(100),
  WEBSHARE_PROXY_REFRESH_MS: Joi.number()
    .integer()
    .min(60_000)
    .default(30 * 60 * 1_000),
  WEBSHARE_PROXY_COUNTRY_CODE_IN: Joi.string().allow('').optional(),
});

FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY prisma ./prisma
COPY samples ./samples
COPY prisma.config.ts tsconfig.json ./
RUN npx prisma generate
COPY src ./src
COPY evals ./evals
RUN npm run build
EXPOSE 8000 8001
CMD ["sh", "-c", "npx prisma migrate deploy && node --import tsx prisma/seed.ts && node dist/server.js"]

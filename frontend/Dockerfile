FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --force
COPY . .
RUN npm run build
ENV HOSTNAME=0.0.0.0
EXPOSE 3000
CMD ["npm", "run", "start", "--", "--hostname", "0.0.0.0"]

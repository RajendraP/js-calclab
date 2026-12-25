FROM node:24-bookworm-slim

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src/api/ ./src/api/
USER node
EXPOSE 3000
CMD ["npm", "start"]

FROM node:24-alpine

WORKDIR /app

COPY backend/package*.json ./backend/
RUN npm ci --prefix backend

COPY backend/tsconfig.json ./backend/
COPY backend/src ./backend/src
RUN npm run build --prefix backend

RUN mkdir -p /app/backend/data /app/backend/uploads

ENV NODE_ENV=production
ENV PORT=4000
EXPOSE 4000

CMD ["node", "backend/dist/server.js"]

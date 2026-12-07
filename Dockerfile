FROM node:24-alpine
WORKDIR /app
COPY package.json ./
COPY backend ./backend
COPY database ./database
COPY frontend ./frontend
RUN mkdir /data && chown node:node /data
USER node
ENV HOST=0.0.0.0 PORT=3000 DB_PATH=/data/bayline.sqlite
EXPOSE 3000
CMD ["node", "backend/server.js"]

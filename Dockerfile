FROM node:24-alpine
WORKDIR /app
COPY package.json server.js store.js seed.js ./
COPY database ./database
COPY index.html script.js workflow.js parts-flow.js theme.js styles.css theme.css ./
COPY images ./images
RUN mkdir /data && chown node:node /data
USER node
ENV HOST=0.0.0.0 PORT=3000 DB_PATH=/data/bayline.sqlite
EXPOSE 3000
CMD ["node", "server.js"]

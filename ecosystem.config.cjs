module.exports = {
  apps: [
    {
      name: "hfconnect-bulk-worker",
      cwd: __dirname,
      script: "npm",
      args: "run worker:bulk",
      autorestart: true,
    },
  ],
};

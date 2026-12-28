import dns from "node:dns";
dns.setServers(["8.8.8.8", "1.1.1.1"])

import app from "./app"
import { connectDB } from "./database"
import { config } from "./config/config.services"

const startServer = async () =>{
    await connectDB()
    app.listen(config.port, config.host, () =>{
        console.log(`Server is running on port ${config.port}`)
    })
}

startServer().catch(() => { console.error("Server could not start"); process.exitCode = 1; })
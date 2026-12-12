CREATE TABLE "DashboardPreference" (
    "userId" TEXT NOT NULL,
    "scope" TEXT NOT NULL,
    "layout" JSONB NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "DashboardPreference_pkey" PRIMARY KEY ("userId", "scope"),
    CONSTRAINT "DashboardPreference_userId_fkey" FOREIGN KEY ("userId")
        REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

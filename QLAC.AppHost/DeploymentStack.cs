using Aspire.Hosting.Docker.Resources.ComposeNodes;

#pragma warning disable ASPIRECOMPUTE003, ASPIREPIPELINES003 // Container registry APIs are experimental.

/// <summary>
/// The stack that <c>aspire publish</c> writes as a Docker Compose file for the AWS server: Traefik, the
/// server, Keycloak and PostgreSQL. Local-only resources (MinIO, Prometheus, Grafana) are left out; images
/// go to S3 instead. Parameters become variables in the server's <c>.env</c> file (see <c>infra/README.md</c>).
/// </summary>
internal static class DeploymentStack
{
    private const string ServerHomeVolume = "qlac-server-home";

    public static void AddDeploymentStack(this IDistributedApplicationBuilder builder)
    {
        builder.AddDockerComposeEnvironment("compose")
            .WithDashboard(enabled: false)
            .ConfigureComposeFile(file =>
            {
                file.Name = "qlac";
                file.AddVolume(new() { Name = ServerHomeVolume, Driver = "local" });
            })
            .ConfigureEnvFile(env => env.Remove("TRAEFIK_BINDMOUNT_0"));

        // Plain configuration, not Aspire parameters: Aspire saves parameter values between runs and would
        // push to the previous registry.
        var registry = builder.AddContainerRegistry(
            "registry",
            builder.Configuration["REGISTRY_ENDPOINT"] ?? "localhost:5000",
            builder.Configuration["REGISTRY_REPOSITORY"] ?? "qlac");

        // CI sets the commit hash, so every release has its own image tag.
        var imageTag = builder.Configuration["IMAGE_TAG"] is { Length: > 0 } tag ? tag : "local";

        var appHost = builder.AddParameter("app-host");
        var authHost = builder.AddParameter("auth-host");
        var storageBucket = builder.AddParameter("storage-bucket");
        var storageRegion = builder.AddParameter("storage-region");
        var postgresPassword = builder.AddParameter("postgres-password", secret: true);
        var keycloakAdminPassword = builder.AddParameter("keycloak-admin-password", secret: true);
        var bffSecret = builder.AddParameter("keycloak-client-secret", secret: true);
        var adminApiSecret = builder.AddParameter("keycloak-admin-api-secret", secret: true);
        var demoUserPassword = builder.AddParameter("demo-user-password", secret: true);
        var defaultAdminPassword = builder.AddParameter("default-admin-password", secret: true);

        // The image creates the Keycloak database; the server's migrations create the Catalog database.
        var postgres = builder.AddPostgres("postgres", password: postgresPassword)
            .WithDataVolume("qlac-postgres-data")
            .WithEnvironment("POSTGRES_DB", "keycloak")
            .PublishAsDockerComposeService((_, service) =>
            {
                Harden(service, memoryLimit: "768m");
                service.Healthcheck = Check("pg_isready -U postgres -d keycloak");
            });
        var catalogDb = postgres.AddDatabase("Catalog");

        var keycloak = builder.AddDockerfile("keycloak", ".", "deploy/keycloak/Dockerfile")
            .WithContainerRegistry(registry)
            .WithRemoteImageTag(imageTag)
            .WithHttpEndpoint(targetPort: 8080, name: "http")
            .WithEnvironment("KC_DB_URL", "jdbc:postgresql://postgres:5432/keycloak")
            .WithEnvironment("KC_DB_USERNAME", "postgres")
            .WithEnvironment("KC_DB_PASSWORD", postgresPassword)
            .WithEnvironment("KC_HOSTNAME", ReferenceExpression.Create($"https://{authHost}"))
            .WithEnvironment("KC_HTTP_ENABLED", "true")
            .WithEnvironment("KC_PROXY_HEADERS", "xforwarded")
            .WithEnvironment("KC_CACHE", "local")
            .WithEnvironment("KC_BOOTSTRAP_ADMIN_USERNAME", "admin")
            .WithEnvironment("KC_BOOTSTRAP_ADMIN_PASSWORD", keycloakAdminPassword)
            .WithEnvironment("QLAC_APP_URL", ReferenceExpression.Create($"https://{appHost}"))
            .WithEnvironment("QLAC_BFF_SECRET", bffSecret)
            .WithEnvironment("QLAC_ADMIN_API_SECRET", adminApiSecret)
            .WithEnvironment("QLAC_DEMO_USER_PASSWORD", demoUserPassword)
            .WaitFor(postgres)
            .PublishAsDockerComposeService((_, service) =>
            {
                Harden(service, memoryLimit: "1400m");
                service.DependsOn["postgres"].Condition = "service_healthy";
                // The Keycloak image has no curl; bash can read the management port directly.
                service.Healthcheck = Check(
                    "exec 3<>/dev/tcp/127.0.0.1/9000; printf 'GET /health/ready HTTP/1.0\\r\\n\\r\\n' >&3; grep -q UP <&3",
                    shell: "bash");
            });

        var server = builder.AddDotnetProject("server", "../QLAC.Server/QLAC.Server.csproj")
            .WithContainerRegistry(registry)
            .WithRemoteImageTag(imageTag)
            .WithReference(catalogDb)
            .WaitFor(postgres)
            .WaitFor(keycloak)
            // Only Traefik can reach the server, so its X-Forwarded-* headers can be trusted.
            .WithEnvironment("ASPNETCORE_FORWARDEDHEADERS_ENABLED", "true")
            .WithEnvironment("Auth__Authority", ReferenceExpression.Create($"https://{authHost}"))
            .WithEnvironment("Auth__Realm", "qlac")
            .WithEnvironment("Auth__ClientId", "qlac-bff")
            .WithEnvironment("Auth__ClientSecret", bffSecret)
            .WithEnvironment("Auth__AdminApi__ClientId", "qlac-admin-api")
            .WithEnvironment("Auth__AdminApi__ClientSecret", adminApiSecret)
            .WithEnvironment("Auth__DefaultAdmin__Username", "admin")
            .WithEnvironment("Auth__DefaultAdmin__Password", defaultAdminPassword)
            // Empty values switch off the local MinIO defaults: AWS S3, signed in as the server's IAM role.
            .WithEnvironment("Storage__ServiceUrl", "")
            .WithEnvironment("Storage__AccessKey", "")
            .WithEnvironment("Storage__SecretKey", "")
            .WithEnvironment("Storage__ForcePathStyle", "false")
            .WithEnvironment("Storage__BucketName", storageBucket)
            .WithEnvironment("Storage__Region", storageRegion)
            .WithEnvironment("Seed__Enabled", "true");

        builder.AddContainer("traefik", "traefik", "v3.8")
            .WithEnvironment("APP_HOST", appHost)
            .WithEnvironment("AUTH_HOST", authHost)
            .WithBindMount("deploy/traefik", "/etc/traefik", isReadOnly: true)
            .WithVolume("qlac-traefik-data", "/data")
            .WithEndpoint(port: 80, targetPort: 80, name: "http", scheme: "http", isExternal: true)
            .WithEndpoint(port: 443, targetPort: 443, name: "https", scheme: "https", isExternal: true)
            .PublishAsDockerComposeService((_, service) =>
            {
                Harden(service, memoryLimit: "128m");
                // The deploy ships this folder next to the Compose file.
                service.Volumes.Single(volume => volume.Type == "bind").Source = "./traefik";
                service.Healthcheck = Check("traefik healthcheck");
            });

        server.PublishAsDockerComposeService((resource, service) =>
        {
            Harden(service, memoryLimit: "768m");
            // Holds the cookie encryption keys, so a deploy does not sign everyone out. Mounted on the app
            // user's home because Docker gives a new volume the owner of the folder it covers.
            service.Volumes.Add(new() { Name = ServerHomeVolume, Type = "volume", Source = ServerHomeVolume, Target = "/home/app" });
            service.DependsOn["postgres"].Condition = "service_healthy";
            service.DependsOn["keycloak"].Condition = "service_healthy";
            // Resolve Keycloak's public address to Traefik, so these calls never leave the Docker network.
            service.Links.Add($"traefik:{authHost.AsEnvironmentPlaceholder(resource)}");
            service.Healthcheck = Check(
                "exec 3<>/dev/tcp/127.0.0.1/8080; printf 'GET /health HTTP/1.0\\r\\n\\r\\n' >&3; grep -q Healthy <&3",
                shell: "bash");
        });

        var webfrontend = builder.AddViteApp("webfrontend", "../frontend").WithPnpm();
        server.PublishWithContainerFiles(webfrontend, "wwwroot");
    }

    private static void Harden(Service service, string memoryLimit)
    {
        service.Restart = "unless-stopped";
        // Without a cap, container logs would slowly fill the disk.
        service.Logging = new() { Driver = "json-file", Options = new() { ["max-size"] = "10m", ["max-file"] = "3" } };
        service.Deploy = new() { Resources = new() { Limits = new() { Memory = memoryLimit } } };
    }

    private static Aspire.Hosting.Docker.Resources.ServiceNodes.Healthcheck Check(string command, string shell = "sh") => new()
    {
        Test = ["CMD", shell, "-c", command],
        Interval = "10s",
        Timeout = "5s",
        Retries = 30,
        StartPeriod = "20s",
    };
}

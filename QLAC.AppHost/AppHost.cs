var builder = DistributedApplication.CreateBuilder(args);

// `aspire publish` describes the AWS deployment; everything below is the local `aspire run` stack.
if (builder.ExecutionContext.IsPublishMode)
{
    builder.AddDeploymentStack();
    builder.Build().Run();
    return;
}

var postgres = builder.AddPostgres("postgres");
var catalogDb = postgres.AddDatabase("Catalog");

var minioUser = builder.AddParameter("minio-user", "minioadmin");
var minioPassword = builder.AddParameter("minio-password", "minioadmin123", secret: true);
var minio = builder.AddContainer("minio", "chainguard/minio")
    .WithImageRegistry("cgr.dev")
    .WithImageSHA256("28f164c066f5ed71e8735361910308da83c38782dd239e9a1218f515063a4f9c")
    .WithArgs("server", "/data", "--console-address", ":9001")
    .WithEnvironment("MINIO_ROOT_USER", minioUser)
    .WithEnvironment("MINIO_ROOT_PASSWORD", minioPassword)
    .WithVolume("qlac-minio-data", "/data")
    .WithHttpEndpoint(targetPort: 9000, name: "api")
    .WithHttpEndpoint(targetPort: 9001, name: "console")
    .WithHttpHealthCheck("/minio/health/live", endpointName: "api");
var minioApi = minio.GetEndpoint("api");

var prometheus = builder.AddContainer("prometheus", "prom/prometheus", "v3.2.1")
    .WithBindMount("./prometheus", "/etc/prometheus", isReadOnly: true)
    .WithVolume("qlac-prometheus-data", "/prometheus")
    .WithArgs(
        "--config.file=/etc/prometheus/prometheus.yml",
        "--storage.tsdb.path=/prometheus",
        "--web.enable-otlp-receiver",
        "--web.enable-lifecycle")
    .WithHttpEndpoint(targetPort: 9090, name: "http")
    .WithHttpHealthCheck("/-/ready");
var prometheusEndpoint = prometheus.GetEndpoint("http");

var grafanaUser = builder.AddParameter("grafana-user", "admin");
var grafanaPassword = builder.AddParameter("grafana-password", "admin123", secret: true);
var grafana = builder.AddContainer("grafana", "grafana/grafana", "11.5.2")
    .WithBindMount("./grafana/provisioning", "/etc/grafana/provisioning", isReadOnly: true)
    .WithBindMount("./grafana/dashboards", "/etc/grafana/dashboards", isReadOnly: true)
    .WithVolume("qlac-grafana-data", "/var/lib/grafana")
    .WithEnvironment("GF_SECURITY_ADMIN_USER", grafanaUser)
    .WithEnvironment("GF_SECURITY_ADMIN_PASSWORD", grafanaPassword)
    .WithEnvironment("GF_AUTH_ANONYMOUS_ENABLED", "true")
    .WithEnvironment("GF_AUTH_ANONYMOUS_ORG_ROLE", "Admin")
    .WithEnvironment("GF_USERS_ALLOW_SIGN_UP", "false")
    .WithEnvironment("GF_DASHBOARDS_DEFAULT_HOME_DASHBOARD_PATH", "/etc/grafana/dashboards/qlac-overview.json")
    .WithEnvironment("PROMETHEUS_URL", prometheusEndpoint)
    .WithHttpEndpoint(targetPort: 3000, name: "http")
    .WithHttpHealthCheck("/api/health")
    .WaitFor(prometheus);

var keycloakAdminUser = builder.AddParameter("keycloak-admin-user", "admin");
var keycloakAdminPassword = builder.AddParameter("keycloak-admin-password", "admin123", secret: true);
var keycloakClientSecret = builder.AddParameter("keycloak-client-secret", "qlac-bff-dev-secret", secret: true);
var keycloakAdminApiSecret = builder.AddParameter("keycloak-admin-api-secret", "qlac-admin-api-dev-secret", secret: true);
var defaultAdminUsername = builder.AddParameter("qlac-default-admin-username", "admin");
var defaultAdminPassword = builder.AddParameter("qlac-default-admin-password", "Admin@123", secret: true);

// Plain-HTTP endpoint on a pinned free host port: the integration's default host port 8080
// is commonly taken by other local containers (e.g. SearXNG), and its HTTPS endpoint uses a
// self-signed cert that browsers and curl reject, which would break OIDC in browser e2e.
var keycloak = builder.AddKeycloak("keycloak", 8080, keycloakAdminUser, keycloakAdminPassword)
    .WithDataVolume("qlac-keycloak-data")
    .WithRealmImport("./keycloak/realms")
    .WithBindMount(
        "./keycloak/providers/qlac-keycloak-theme.jar",
        "/opt/keycloak/providers/qlac-keycloak-theme.jar",
        isReadOnly: true)
    .WithHttpEndpoint(name: "bff", port: 8180, targetPort: 8080);

var server = builder.AddDotnetProject("server", "../QLAC.Server/QLAC.Server.csproj")
    .WithReference(catalogDb)
    .WaitFor(catalogDb)
    .WithReference(minioApi)
    .WaitFor(minio)
    .WithReference(keycloak)
    .WaitFor(keycloak)
    .WithEnvironment("Auth__Authority", "http://localhost:8180")
    .WithEnvironment("Auth__Realm", "qlac")
    .WithEnvironment("Auth__ClientId", "qlac-bff")
    .WithEnvironment("Auth__ClientSecret", keycloakClientSecret)
    .WithEnvironment("Auth__AdminUsername", keycloakAdminUser)
    .WithEnvironment("Auth__AdminPassword", keycloakAdminPassword)
    .WithEnvironment("Auth__AdminApi__ClientId", "qlac-admin-api")
    .WithEnvironment("Auth__AdminApi__ClientSecret", keycloakAdminApiSecret)
    .WithEnvironment("Auth__DefaultAdmin__Username", defaultAdminUsername)
    .WithEnvironment("Auth__DefaultAdmin__Password", defaultAdminPassword)
    .WithEnvironment("Auth__RequireHttpsMetadata", "false")
    .WithEnvironment("Storage__ServiceUrl", minioApi)
    .WithEnvironment("Storage__AccessKey", minioUser)
    .WithEnvironment("Storage__SecretKey", minioPassword)
    .WithEnvironment("Storage__BucketName", "catalog-images")
    .WithEnvironment("Storage__ForcePathStyle", "true")
    .WithEnvironment("PROMETHEUS_OTLP_ENDPOINT", prometheusEndpoint)
    .WithHttpHealthCheck("/health")
    .WithExternalHttpEndpoints();

builder.AddViteApp("webfrontend", "../frontend")
    .WithPnpm()
    // Pinned so Playwright's default baseURL (frontend/playwright.config.ts) works without overrides.
    .WithEndpoint("http", endpoint => endpoint.Port = 5173)
    .WithReference(server)
    .WaitFor(server);

builder.Build().Run();

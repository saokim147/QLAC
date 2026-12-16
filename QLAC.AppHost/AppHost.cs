var builder = DistributedApplication.CreateBuilder(args);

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

var server = builder.AddDotnetProject("server", "../QLAC.Server/QLAC.Server.csproj")
    .WithReference(catalogDb)
    .WaitFor(catalogDb)
    .WithReference(minioApi)
    .WaitFor(minio)
    .WithEnvironment("Storage__ServiceUrl", minioApi)
    .WithEnvironment("Storage__AccessKey", minioUser)
    .WithEnvironment("Storage__SecretKey", minioPassword)
    .WithEnvironment("Storage__BucketName", "catalog-images")
    .WithEnvironment("Storage__ForcePathStyle", "true")
    .WithHttpHealthCheck("/health")
    .WithExternalHttpEndpoints();

var webfrontend = builder.AddViteApp("webfrontend", "../frontend")
    .WithPnpm()
    .WithReference(server)
    .WaitFor(server);

server.PublishWithContainerFiles(webfrontend, "wwwroot");

builder.Build().Run();

using FluentValidation;
using QLAC.Server.BuildingBlocks.Auth;
using QLAC.Server.Modules.Catalog.Data;

namespace QLAC.Server.Modules.Catalog.Commands;

public sealed record CreateCertificateTemplateRequest(
    string Code, int Version, string Name, string PromulgationDecision, DateOnly ApprovedAt,
    string OwnershipScope, long DistributionUnitId, long ManagementUnitId,
    string TrackingMode, int PlyCount, string ContentMode,
    long? SerialSchemaId = null, long? OwnerUnitId = null, string? ApprovedBy = null,
    long? ReplacesTemplateId = null, string? LineOfBusiness = null, string? InsuredObject = null,
    long? InsuranceProductRef = null);

public sealed class CreateCertificateTemplateValidator : AbstractValidator<CreateCertificateTemplateRequest>
{
    public CreateCertificateTemplateValidator()
    {
        RuleFor(x => x.Code).NotEmpty();
        RuleFor(x => x.Version).GreaterThan(0);
        RuleFor(x => x.Name).NotEmpty();
        RuleFor(x => x.PromulgationDecision).NotEmpty();
        RuleFor(x => x.ApprovedAt).NotEmpty();
        RuleFor(x => x.DistributionUnitId).GreaterThan(0);
        RuleFor(x => x.ManagementUnitId).GreaterThan(0);
        RuleFor(x => x.OwnershipScope).Must(s => s is "HQ_SHARED" or "BRANCH_LOCKED")
            .WithMessage("Use HQ_SHARED or BRANCH_LOCKED.");
        RuleFor(x => x.OwnerUnitId).NotNull().GreaterThan(0).When(x => x.OwnershipScope == "BRANCH_LOCKED");
        RuleFor(x => x.TrackingMode).Must(s => s is "QUANTITY" or "SERIALIZED")
            .WithMessage("Use QUANTITY or SERIALIZED.");
        RuleFor(x => x.SerialSchemaId).NotNull().GreaterThan(0).When(x => x.TrackingMode == "SERIALIZED");
        RuleFor(x => x.PlyCount).GreaterThan(0);
        RuleFor(x => x.ContentMode).Must(s => s is "WITH_CONTENT" or "BLANK")
            .WithMessage("Use WITH_CONTENT or BLANK.");
    }
}

public static class CreateCertificateTemplateHandler
{
    public static async Task<long> Handle(
        CreateCertificateTemplateRequest command,
        CatalogDbContext db,
        ICurrentActorAccessor actorAccessor,
        CancellationToken ct)
    {
        CatalogCommandRules.EnsureActorCanMutateTemplate(
            actorAccessor.Current,
            command.OwnershipScope,
            command.OwnerUnitId);

        if (command.ApprovedAt == default || string.IsNullOrWhiteSpace(command.PromulgationDecision))
        {
            throw new ArgumentException(
                "An approved certificate template requires a promulgation decision and approval date.",
                nameof(command));
        }

        var template = ToTemplate(command);
        var detail = template.CertificateDetail!;

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await CatalogCommandRules.EnsureSerialSchemaAvailableAsync(db, detail, null, ct);
        template.Status = "ACTIVE";
        db.PublicationTemplates.Add(template);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return template.Id;
    }

    internal static PublicationTemplate ToTemplate(CreateCertificateTemplateRequest command) => new()
    {
        Code = command.Code,
        Version = command.Version,
        Name = command.Name,
        ItemKind = "CERTIFICATE",
        Status = "ACTIVE",
        OwnershipScope = command.OwnershipScope,
        DistributionUnitId = command.DistributionUnitId,
        ManagementUnitId = command.ManagementUnitId,
        ApprovedAt = command.ApprovedAt,
        ApprovedBy = command.ApprovedBy,
        PromulgationDecision = command.PromulgationDecision,
        ReplacesTemplateId = command.ReplacesTemplateId,
        OwnerUnitId = command.OwnerUnitId,
        LineOfBusiness = command.LineOfBusiness,
        InsuredObject = command.InsuredObject,
        InsuranceProductRef = command.InsuranceProductRef,
        CertificateDetail = new CertificateTemplateDetail
        {
            TrackingMode = command.TrackingMode,
            SerialSchemaId = command.SerialSchemaId,
            PlyCount = command.PlyCount,
            ContentMode = command.ContentMode
        }
    };
}

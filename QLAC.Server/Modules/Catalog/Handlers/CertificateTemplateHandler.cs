using FluentValidation;
using QLAC.Server.Modules.Catalog.Data;
using QLAC.Server.Modules.Catalog.Repository;

namespace QLAC.Server.Modules.Catalog.Handlers;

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
    public static Task<long> Handle(CreateCertificateTemplateRequest command, ICatalogRepository repository, CancellationToken ct)
    {
        var template = ToTemplate(command);
        return repository.CreateCertificateTemplateAsync(template, template.CertificateDetail!, ct);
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

public sealed record UpdateCertificateTemplate(long Id, CreateCertificateTemplateRequest Template);

public sealed class UpdateCertificateTemplateValidator : AbstractValidator<UpdateCertificateTemplate>
{
    public UpdateCertificateTemplateValidator()
    {
        RuleFor(x => x.Template).SetValidator(new CreateCertificateTemplateValidator());
        RuleFor(x => x.Template.ReplacesTemplateId).NotEqual(x => x.Id)
            .WithMessage("A certificate template cannot replace itself.");
    }
}

public static class UpdateCertificateTemplateHandler
{
    public static Task<bool> Handle(UpdateCertificateTemplate command, 
        ICatalogRepository repository, 
        CancellationToken ct) =>
        repository.UpdateCertificateTemplateAsync(command.Id, 
            CreateCertificateTemplateHandler.ToTemplate(command.Template), 
            ct);
}

using System.Net;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.Net.Http.Headers;

var builder = WebApplication.CreateBuilder(args);

// Syncfusion license (removes the trial banner). Supply it through configuration, for example the
// environment variable Syncfusion__LicenseKey, never in source control.
var syncfusionLicenseKey = builder.Configuration["Syncfusion:LicenseKey"];
if (!string.IsNullOrWhiteSpace(syncfusionLicenseKey))
{
    Syncfusion.Licensing.SyncfusionLicenseProvider.RegisterLicense(syncfusionLicenseKey);
}

builder.Services.AddRazorPages();
builder.Services.AddHealthChecks();

// ---------------------------------------------------------------------------------------------
// Reverse proxy / load balancer support (Cloudflare, Google Cloud Load Balancing, App Service).
// ---------------------------------------------------------------------------------------------
var forwarded = builder.Configuration.GetSection("ForwardedHeaders");
var trustAllProxies = forwarded.GetValue("TrustAllProxies", false);
var enableForwardedHost = forwarded.GetValue("EnableForwardedHost", true);
var enableForwardedPrefix = forwarded.GetValue("EnableForwardedPrefix", true);
var trustedProxies = forwarded.GetSection("KnownProxies").Get<string[]>() ?? Array.Empty<string>();
var trustedNetworks = forwarded.GetSection("KnownNetworks").Get<string[]>() ?? Array.Empty<string>();
var forwardedAllowedHosts = forwarded.GetSection("AllowedHosts").Get<string[]>() ?? Array.Empty<string>();

builder.Services.Configure<ForwardedHeadersOptions>(options =>
{
    options.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    if (enableForwardedHost)
    {
        options.ForwardedHeaders |= ForwardedHeaders.XForwardedHost;
    }

    if (enableForwardedPrefix)
    {
        options.ForwardedHeaders |= ForwardedHeaders.XForwardedPrefix;
    }

    // One entry per proxy hop that is allowed to rewrite the client address/scheme/host.
    options.ForwardLimit = forwarded.GetValue<int?>("ForwardLimit") ?? 2;

    if (trustAllProxies)
    {
        // Only safe when the app cannot be reached except through the proxies
        // (for example App Service access restrictions that allow only the load balancer).
        options.KnownProxies.Clear();
        options.KnownIPNetworks.Clear();
    }

    foreach (var proxy in trustedProxies)
    {
        if (!IPAddress.TryParse(proxy, out var address))
        {
            throw new InvalidOperationException($"ForwardedHeaders:KnownProxies contains an invalid IP address '{proxy}'.");
        }

        options.KnownProxies.Add(address);
    }

    foreach (var network in trustedNetworks)
    {
        if (!System.Net.IPNetwork.TryParse(network, out var range))
        {
            throw new InvalidOperationException($"ForwardedHeaders:KnownNetworks contains an invalid CIDR range '{network}'.");
        }

        options.KnownIPNetworks.Add(range);
    }

    // Restrict X-Forwarded-Host to the public host names so links cannot be spoofed.
    foreach (var host in forwardedAllowedHosts)
    {
        options.AllowedHosts.Add(host);
    }
});

// Sub-path hosting. BasePath is the public prefix, e.g. "/aspnet-core-diagram-organizational-chart".
var configuredBasePath = builder.Configuration["BasePath"]?.Trim().Trim('/');
var pathBase = string.IsNullOrEmpty(configuredBasePath)
    ? PathString.Empty
    : new PathString($"/{configuredBasePath}");

var useHttpsRedirection = builder.Configuration.GetValue("Hosting:UseHttpsRedirection", true);
var useHsts = builder.Configuration.GetValue("Hosting:UseHsts", true);
builder.Services.AddHsts(options =>
{
    options.MaxAge = TimeSpan.FromDays(builder.Configuration.GetValue("Hosting:HstsMaxAgeDays", 180));
    options.IncludeSubDomains = builder.Configuration.GetValue("Hosting:HstsIncludeSubDomains", false);
});

var app = builder.Build();

// 1. Restore the original client IP, scheme (https), host and, when sent, X-Forwarded-Prefix.
app.UseForwardedHeaders();

// 2. Apply the base path. Works whether the proxy keeps the prefix (/base/page) or strips it (/page):
//    - prefix present: it is moved from Path to PathBase;
//    - prefix stripped: PathBase is set so generated links and asset URLs still carry it;
//    - a trusted X-Forwarded-Prefix that already set PathBase is kept.
if (pathBase.HasValue)
{
    app.Use((context, next) =>
    {
        var request = context.Request;
        if (request.Path.StartsWithSegments(pathBase, StringComparison.OrdinalIgnoreCase, out var remaining))
        {
            request.PathBase = pathBase;
            request.Path = remaining;
        }
        else if (!request.PathBase.HasValue)
        {
            request.PathBase = pathBase;
        }

        // "/base" without the trailing slash: redirect so relative browser behaviour is predictable.
        if (!request.Path.HasValue && HttpMethods.IsGet(request.Method))
        {
            context.Response.Redirect($"{request.PathBase}/{request.QueryString}", permanent: false);
            return Task.CompletedTask;
        }

        return next(context);
    });
}

if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler("/Error");
    if (useHsts)
    {
        app.UseHsts();
    }
}

// Behind TLS-terminating proxies this is a no-op once X-Forwarded-Proto is trusted, so it cannot loop.
if (useHttpsRedirection)
{
    app.UseHttpsRedirection();
}

app.UseStaticFiles(new StaticFileOptions
{
    OnPrepareResponse = context =>
    {
        // Files referenced with asp-append-version (?v=hash) can be cached for a long time by
        // browsers and by the Cloudflare / Google CDN layers; everything else is revalidated.
        var headers = context.Context.Response.Headers;
        headers[HeaderNames.CacheControl] = context.Context.Request.Query.ContainsKey("v")
            ? "public,max-age=31536000,immutable"
            : "public,max-age=3600";
    }
});

app.UseRouting();

app.UseAuthorization();

// Load balancer health probe. Answers at /healthz and at {BasePath}/healthz.
app.MapHealthChecks("/healthz");

app.MapRazorPages();

app.Run();

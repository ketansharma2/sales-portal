export default function LeadsTableSkeleton({ rows = 12 }) {
  const skeletonClass =
    "bg-gray-200 rounded motion-safe:animate-pulse";

  return (
    <>
      <tr>
        <td colSpan={12} className="sr-only">
          <span role="status">Loading leads...</span>
        </td>
      </tr>

      {Array.from({ length: rows }).map((_, index) => (
        <tr
          key={`skeleton-${index}`}
          aria-hidden="true"
          className="border-b border-gray-100 h-[60px]"
        >
          {/* Sourcing Date */}
          <td className="px-2 py-2">
            <div className={`${skeletonClass} h-3 w-14 mx-auto max-w-full`} />
          </td>

          {/* Company Name */}
          <td className="px-3 py-2">
            <div className={`${skeletonClass} h-3 w-4/5`} />
          </td>

          {/* Category */}
          <td className="px-2 py-2">
            <div className={`${skeletonClass} h-3 w-3/4 mx-auto`} />
          </td>

          {/* City / State */}
          <td className="px-2 py-2">
            <div className={`${skeletonClass} h-3 w-4/5 mx-auto`} />
          </td>

          {/* Contact Details */}
          <td className="px-3 py-2">
            <div className="space-y-1.5">
              <div className={`${skeletonClass} h-3 w-4/5`} />
              <div className={`${skeletonClass} h-2 w-3/5`} />
              <div className={`${skeletonClass} h-2 w-full`} />
            </div>
          </td>

          {/* Latest Interaction */}
          <td className="px-2 py-2">
            <div className="space-y-1.5">
              <div className={`${skeletonClass} h-3 w-16 mx-auto max-w-full`} />
              <div className={`${skeletonClass} h-2 w-4/5 mx-auto`} />
            </div>
          </td>

          {/* Next Followup */}
          <td className="px-2 py-2">
            <div className={`${skeletonClass} h-3 w-14 mx-auto max-w-full`} />
          </td>

          {/* Status */}
          <td className="px-2 py-2">
            <div className={`${skeletonClass} h-5 w-14 mx-auto max-w-full`} />
          </td>

          {/* Sub-Status */}
          <td className="px-2 py-2">
            <div className={`${skeletonClass} h-3 w-3/4 mx-auto`} />
          </td>

          {/* Franchise */}
          <td className="px-2 py-2">
            <div className={`${skeletonClass} h-3 w-4/5 mx-auto`} />
          </td>

          {/* Projection */}
          <td className="px-2 py-2">
            <div className={`${skeletonClass} h-3 w-3/4 mx-auto`} />
          </td>

          {/* Action Buttons */}
          <td className="px-1 py-2 sticky right-0 bg-white border-l border-gray-200">
            <div className="flex justify-center gap-1">
              {Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className={`${skeletonClass} h-5 w-5 shrink-0`}
                />
              ))}
            </div>
          </td>
        </tr>
      ))}
    </>
  );
}
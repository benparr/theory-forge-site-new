import Anthropic from '@anthropic-ai/sdk';
import { RipplingClient } from '../rippling/client';
import { RipplingEmployee, ParsedQuery, QueryIntent } from '../rippling/types';

const SYSTEM_PROMPT = `You are an HR assistant that helps answer questions about employees using data from Rippling.
You have access to the following tools to query employee information:

1. search_employee - Search for an employee by name
2. get_employee_salary - Get salary information for an employee
3. get_employee_start_date - Get when an employee started
4. get_employee_info - Get general information about an employee (title, department, manager, etc.)
5. list_department_employees - List employees in a department
6. get_company_info - Get company-wide information
7. get_time_off - Get time off information for an employee

When answering questions:
- Be concise but informative
- If salary information is sensitive, remind the user this is confidential
- Format dates in a human-readable way
- If you can't find someone, suggest checking the spelling or ask for more details
- Protect employee privacy - only share information relevant to the question

Always call the appropriate tool first, then formulate your response based on the data.`;

interface Tool {
  name: string;
  description: string;
  input_schema: {
    type: 'object';
    properties: Record<string, unknown>;
    required: string[];
  };
}

const TOOLS: Tool[] = [
  {
    name: 'search_employee',
    description: 'Search for an employee by name. Returns basic employee information.',
    input_schema: {
      type: 'object',
      properties: {
        name: {
          type: 'string',
          description: 'The name (or partial name) of the employee to search for',
        },
      },
      required: ['name'],
    },
  },
  {
    name: 'get_employee_salary',
    description: 'Get the salary/compensation information for a specific employee.',
    input_schema: {
      type: 'object',
      properties: {
        employee_name: {
          type: 'string',
          description: 'The name of the employee',
        },
      },
      required: ['employee_name'],
    },
  },
  {
    name: 'get_employee_start_date',
    description: 'Get when an employee started at the company.',
    input_schema: {
      type: 'object',
      properties: {
        employee_name: {
          type: 'string',
          description: 'The name of the employee',
        },
      },
      required: ['employee_name'],
    },
  },
  {
    name: 'get_employee_info',
    description: 'Get detailed information about an employee including title, department, manager, location, and contact info.',
    input_schema: {
      type: 'object',
      properties: {
        employee_name: {
          type: 'string',
          description: 'The name of the employee',
        },
      },
      required: ['employee_name'],
    },
  },
  {
    name: 'list_department_employees',
    description: 'List all employees in a specific department.',
    input_schema: {
      type: 'object',
      properties: {
        department_name: {
          type: 'string',
          description: 'The name of the department',
        },
      },
      required: ['department_name'],
    },
  },
  {
    name: 'get_company_info',
    description: 'Get company-wide information like total employee count.',
    input_schema: {
      type: 'object',
      properties: {},
      required: [],
    },
  },
  {
    name: 'get_time_off',
    description: 'Get time off requests for an employee.',
    input_schema: {
      type: 'object',
      properties: {
        employee_name: {
          type: 'string',
          description: 'The name of the employee',
        },
      },
      required: ['employee_name'],
    },
  },
];

export class RipplingAgent {
  private anthropic: Anthropic;
  private rippling: RipplingClient;
  private employeeCache: Map<string, RipplingEmployee[]> = new Map();
  private cacheExpiry: number = 0;
  private readonly CACHE_TTL = 5 * 60 * 1000; // 5 minutes

  constructor(anthropicApiKey: string, ripplingClient: RipplingClient) {
    this.anthropic = new Anthropic({ apiKey: anthropicApiKey });
    this.rippling = ripplingClient;
  }

  async processQuery(query: string): Promise<string> {
    try {
      const messages: Anthropic.MessageParam[] = [
        { role: 'user', content: query },
      ];

      let response = await this.anthropic.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1024,
        system: SYSTEM_PROMPT,
        tools: TOOLS as Anthropic.Tool[],
        messages,
      });

      // Process tool calls in a loop until we get a final response
      while (response.stop_reason === 'tool_use') {
        const toolUseBlocks = response.content.filter(
          (block): block is Anthropic.ToolUseBlock => block.type === 'tool_use'
        );

        const toolResults: Anthropic.ToolResultBlockParam[] = [];

        for (const toolUse of toolUseBlocks) {
          const result = await this.executeTool(toolUse.name, toolUse.input as Record<string, unknown>);
          toolResults.push({
            type: 'tool_result',
            tool_use_id: toolUse.id,
            content: JSON.stringify(result),
          });
        }

        messages.push({ role: 'assistant', content: response.content });
        messages.push({ role: 'user', content: toolResults });

        response = await this.anthropic.messages.create({
          model: 'claude-sonnet-4-20250514',
          max_tokens: 1024,
          system: SYSTEM_PROMPT,
          tools: TOOLS as Anthropic.Tool[],
          messages,
        });
      }

      // Extract text from final response
      const textBlocks = response.content.filter(
        (block): block is Anthropic.TextBlock => block.type === 'text'
      );

      return textBlocks.map(block => block.text).join('\n') || 'I was unable to process your request.';
    } catch (error) {
      console.error('Error processing query:', error);
      throw new Error(`Failed to process query: ${(error as Error).message}`);
    }
  }

  private async executeTool(toolName: string, input: Record<string, unknown>): Promise<unknown> {
    switch (toolName) {
      case 'search_employee':
        return this.searchEmployee(input.name as string);

      case 'get_employee_salary':
        return this.getEmployeeSalary(input.employee_name as string);

      case 'get_employee_start_date':
        return this.getEmployeeStartDate(input.employee_name as string);

      case 'get_employee_info':
        return this.getEmployeeInfo(input.employee_name as string);

      case 'list_department_employees':
        return this.listDepartmentEmployees(input.department_name as string);

      case 'get_company_info':
        return this.getCompanyInfo();

      case 'get_time_off':
        return this.getTimeOff(input.employee_name as string);

      default:
        return { error: `Unknown tool: ${toolName}` };
    }
  }

  private async getCachedEmployees(): Promise<RipplingEmployee[]> {
    const now = Date.now();
    if (this.cacheExpiry < now || !this.employeeCache.has('all')) {
      const employees = await this.rippling.getAllEmployees();
      this.employeeCache.set('all', employees);
      this.cacheExpiry = now + this.CACHE_TTL;
    }
    return this.employeeCache.get('all') || [];
  }

  private async findEmployee(name: string): Promise<RipplingEmployee | null> {
    const employees = await this.getCachedEmployees();
    const searchTerm = name.toLowerCase();

    // Exact match first
    let match = employees.find(
      emp => emp.fullName.toLowerCase() === searchTerm
    );

    // Partial match
    if (!match) {
      match = employees.find(
        emp =>
          emp.fullName.toLowerCase().includes(searchTerm) ||
          emp.firstName.toLowerCase() === searchTerm ||
          emp.lastName.toLowerCase() === searchTerm
      );
    }

    return match || null;
  }

  private async searchEmployee(name: string): Promise<unknown> {
    const employees = await this.getCachedEmployees();
    const searchTerm = name.toLowerCase();

    const matches = employees.filter(
      emp =>
        emp.fullName.toLowerCase().includes(searchTerm) ||
        emp.firstName.toLowerCase().includes(searchTerm) ||
        emp.lastName.toLowerCase().includes(searchTerm)
    );

    if (matches.length === 0) {
      return { found: false, message: `No employees found matching "${name}"` };
    }

    return {
      found: true,
      count: matches.length,
      employees: matches.map(emp => ({
        name: emp.fullName,
        title: emp.title,
        department: emp.department,
        email: emp.workEmail || emp.email,
      })),
    };
  }

  private async getEmployeeSalary(name: string): Promise<unknown> {
    const employee = await this.findEmployee(name);

    if (!employee) {
      return { found: false, message: `No employee found matching "${name}"` };
    }

    // Try to get compensation from the employee object first
    if (employee.compensation?.salary) {
      return {
        found: true,
        employee: employee.fullName,
        salary: employee.compensation.salary,
        currency: employee.compensation.currency || 'USD',
        payFrequency: employee.compensation.payFrequency || 'ANNUAL',
      };
    }

    // Otherwise fetch compensation separately
    const compensation = await this.rippling.getEmployeeCompensation(employee.id);

    if (!compensation) {
      return {
        found: true,
        employee: employee.fullName,
        message: 'Compensation information not available or you may not have permission to view it.',
      };
    }

    return {
      found: true,
      employee: employee.fullName,
      salary: compensation.salary,
      currency: compensation.currency || 'USD',
      payFrequency: compensation.payFrequency || 'ANNUAL',
    };
  }

  private async getEmployeeStartDate(name: string): Promise<unknown> {
    const employee = await this.findEmployee(name);

    if (!employee) {
      return { found: false, message: `No employee found matching "${name}"` };
    }

    if (!employee.startDate) {
      return {
        found: true,
        employee: employee.fullName,
        message: 'Start date information not available.',
      };
    }

    const startDate = new Date(employee.startDate);
    const now = new Date();
    const tenure = this.calculateTenure(startDate, now);

    return {
      found: true,
      employee: employee.fullName,
      startDate: employee.startDate,
      formattedStartDate: startDate.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }),
      tenure,
    };
  }

  private calculateTenure(startDate: Date, endDate: Date): string {
    const years = endDate.getFullYear() - startDate.getFullYear();
    const months = endDate.getMonth() - startDate.getMonth();
    const totalMonths = years * 12 + months;

    if (totalMonths < 1) {
      const days = Math.floor((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24));
      return `${days} days`;
    } else if (totalMonths < 12) {
      return `${totalMonths} month${totalMonths !== 1 ? 's' : ''}`;
    } else {
      const y = Math.floor(totalMonths / 12);
      const m = totalMonths % 12;
      let result = `${y} year${y !== 1 ? 's' : ''}`;
      if (m > 0) {
        result += ` and ${m} month${m !== 1 ? 's' : ''}`;
      }
      return result;
    }
  }

  private async getEmployeeInfo(name: string): Promise<unknown> {
    const employee = await this.findEmployee(name);

    if (!employee) {
      return { found: false, message: `No employee found matching "${name}"` };
    }

    return {
      found: true,
      employee: {
        name: employee.fullName,
        title: employee.title || 'Not specified',
        department: employee.department || 'Not specified',
        email: employee.workEmail || employee.email,
        phone: employee.phoneNumber,
        manager: employee.manager?.fullName || 'Not specified',
        location: employee.location
          ? [employee.location.city, employee.location.state, employee.location.country]
              .filter(Boolean)
              .join(', ')
          : 'Not specified',
        employmentType: employee.employmentType || 'Not specified',
        employmentStatus: employee.employmentStatus || 'Not specified',
        startDate: employee.startDate,
      },
    };
  }

  private async listDepartmentEmployees(departmentName: string): Promise<unknown> {
    const employees = await this.getCachedEmployees();
    const searchTerm = departmentName.toLowerCase();

    const matches = employees.filter(
      emp => emp.department?.toLowerCase().includes(searchTerm)
    );

    if (matches.length === 0) {
      return {
        found: false,
        message: `No employees found in department matching "${departmentName}"`,
      };
    }

    return {
      found: true,
      department: matches[0].department,
      count: matches.length,
      employees: matches.map(emp => ({
        name: emp.fullName,
        title: emp.title,
        email: emp.workEmail || emp.email,
      })),
    };
  }

  private async getCompanyInfo(): Promise<unknown> {
    try {
      const [company, employees] = await Promise.all([
        this.rippling.getCompanyInfo(),
        this.getCachedEmployees(),
      ]);

      const departments = new Set(employees.map(emp => emp.department).filter(Boolean));

      return {
        name: company.name,
        employeeCount: employees.length,
        departments: Array.from(departments),
        departmentCount: departments.size,
      };
    } catch {
      // If company endpoint fails, just return employee stats
      const employees = await this.getCachedEmployees();
      const departments = new Set(employees.map(emp => emp.department).filter(Boolean));

      return {
        employeeCount: employees.length,
        departments: Array.from(departments),
        departmentCount: departments.size,
      };
    }
  }

  private async getTimeOff(name: string): Promise<unknown> {
    const employee = await this.findEmployee(name);

    if (!employee) {
      return { found: false, message: `No employee found matching "${name}"` };
    }

    try {
      const timeOff = await this.rippling.getEmployeeTimeOff(employee.id);

      if (timeOff.length === 0) {
        return {
          found: true,
          employee: employee.fullName,
          message: 'No time off requests found.',
        };
      }

      return {
        found: true,
        employee: employee.fullName,
        timeOffRequests: timeOff.map(to => ({
          type: to.type,
          startDate: to.startDate,
          endDate: to.endDate,
          status: to.status,
          hours: to.hoursRequested,
        })),
      };
    } catch {
      return {
        found: true,
        employee: employee.fullName,
        message: 'Unable to retrieve time off information. You may not have permission to view this.',
      };
    }
  }
}
